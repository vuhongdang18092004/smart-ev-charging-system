package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;
import static com.smart.evcharging.backend.service.suggestion.StationRanker.*;
import static org.junit.jupiter.api.Assertions.*;

import com.smart.evcharging.backend.config.StationSuggestionProperties;
import com.smart.evcharging.backend.dto.response.StationSuggestionResponse.Mode;
import com.smart.evcharging.backend.service.impl.StationSuggestionServiceImpl;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SuggestionAlgorithmsTest {
    static final Point A = new Point(10, 106);
    static final Point B = new Point(10, 108);
    static final UUID MODEL = UUID.randomUUID();
    static final UUID BRAND = UUID.randomUUID();
    static final StationSuggestionProperties SETTINGS = new StationSuggestionProperties(.1,.1,.85,10,5,20,30,9,.001);

    static Trip trip(double soc, double battery, int nedc, Double consumption) {
        return new Trip(A,B,soc,.85,10.0,"{\"d\":4,\"t\":3,\"c\":3}",MODEL,BRAND,battery,nedc,consumption,7.4,100.0);
    }

    static Port port(UUID station, Point point, String current, Double power, BigDecimal price) {
        return new Port(station,"Fixture","Fixture",point,price,"open",station,"Operator",
                UUID.randomUUID(),"available",power,UUID.randomUUID(),"FIXTURE","Test",current);
    }

    @Test
    void usesManualConsumptionBeforeNedcAndAppliesTheSameSafetyFactor() {
        assertEquals(.22, RangeCalculator.calculate(trip(.4, 60, 400, .2), SETTINGS).consumption(), 1e-10);
        assertEquals(.22, RangeCalculator.calculate(trip(.4, 60, 0, .2), SETTINGS).consumption(), 1e-10);
        assertEquals(.165, RangeCalculator.calculate(trip(.4, 60, 400, 0.0), SETTINGS).consumption(), 1e-10);
    }

    @Test
    void calculatesIndependentRangesAndClassifies() {
        Energy e = RangeCalculator.calculate(trip(.4,60,400,.15), SETTINGS);
        assertEquals(.165,e.consumption(),1e-10);
        assertEquals(109.0909,e.initialRange(),.001);
        assertEquals(272.7273,e.postChargeRange(),.001);
        assertEquals(.165,RangeCalculator.calculate(trip(.4,60,400,null),SETTINGS).consumption(),1e-10);
        assertEquals(Mode.NO_CHARGE_REQUIRED,StationSuggestionServiceImpl.classify(e,100));
        assertEquals(Mode.SINGLE_STOP_POSSIBLE,StationSuggestionServiceImpl.classify(e,300));
        assertEquals(Mode.MULTI_STOP_REQUIRED,StationSuggestionServiceImpl.classify(e,400));
        double first = e.initialRange(), both = first + e.postChargeRange();
        assertEquals(Mode.NO_CHARGE_REQUIRED,StationSuggestionServiceImpl.classify(e,first));
        assertEquals(Mode.SINGLE_STOP_POSSIBLE,StationSuggestionServiceImpl.classify(e,Math.nextUp(first)));
        assertEquals(Mode.SINGLE_STOP_POSSIBLE,StationSuggestionServiceImpl.classify(e,both));
        assertEquals(Mode.MULTI_STOP_REQUIRED,StationSuggestionServiceImpl.classify(e,Math.nextUp(both)));
        for (double soc : List.of(0.,.05,.1)) {
            Energy low = RangeCalculator.calculate(trip(soc,60,400,.15), SETTINGS);
            assertEquals(0,low.initialRange());
            assertEquals(Mode.INSUFFICIENT_INITIAL_RANGE,StationSuggestionServiceImpl.classify(low,1));
        }
        assertTrue(RangeCalculator.calculate(trip(1,60,400,.15),SETTINGS).initialRange() > e.postChargeRange());
        assertThrows(IllegalArgumentException.class,() -> RangeCalculator.calculate(trip(.4,60,0,null),SETTINGS));
        assertThrows(IllegalArgumentException.class,() -> RangeCalculator.calculate(trip(.4,0,400,.15),SETTINGS));
    }

    @Test
    void projectsStationsAndInterpolatesReserveWithDuplicatePoints() {
        var filter = new CorridorFilter(new Route(240,120,List.of(A,A,new Point(10,107),B)));
        var on = filter.project(new Point(10,107));
        assertEquals(0,on.distanceToRouteKm(),.001);
        assertEquals(120,on.distanceAlongRouteKm(),.001);
        assertTrue(filter.project(new Point(10.04,107)).distanceToRouteKm() < 10);
        assertTrue(filter.project(new Point(10.2,107)).distanceToRouteKm() > 10);
        assertEquals(A,filter.project(new Point(10,105.99)).point());
        var reserve = filter.reservePoint(60);
        assertEquals(106.5,reserve.point().longitude(),.001);
        assertEquals(1,reserve.segmentIndex());
        assertThrows(IllegalArgumentException.class,() -> new CorridorFilter(new Route(240,120,List.of(A,A))));
    }

    @Test
    void enforcesRoadEnergyAndUsesVehicleAndPortPower() {
        Trip trip = trip(.4,60,400,.15);
        Energy e = RangeCalculator.calculate(trip,SETTINGS);
        var soc = FeasibilityChecker.evaluate(e,e.initialRange(),e.postChargeRange(),.001);
        assertNotNull(soc);
        assertEquals(.1,soc.arrival(),1e-9);
        assertEquals(.1,soc.destination(),1e-9);
        assertNull(FeasibilityChecker.evaluate(e,120,100.0,.001));
        assertNull(FeasibilityChecker.evaluate(e,80,300.0,.001));
        UUID id = UUID.randomUUID();
        assertEquals(7.4,FeasibilityChecker.charge(trip,e,port(id,A,"AC",22.0,BigDecimal.ONE),soc).effectivePower());
        assertEquals(100,FeasibilityChecker.charge(trip,e,port(id,A,"DC",150.0,BigDecimal.ONE),soc).effectivePower());
        assertEquals(50,FeasibilityChecker.charge(trip,e,port(id,A,"DC",50.0,BigDecimal.ONE),soc).effectivePower());
        var unknown = FeasibilityChecker.charge(trip,e,port(id,A,"AC",null,null),soc);
        assertNull(unknown.minutes());
        assertNull(unknown.cost());
    }

    @Test
    void normalizesBeforeTopKAndDeduplicatesStationOptions() {
        UUID a = new UUID(0,1), b = new UUID(0,2);
        var input = List.of(new Option<>(a,a,new Criteria(20.0,30.0,40.0),"slower"),
                new Option<>(a,b,new Criteria(20.0,10.0,40.0),"fast"),
                new Option<>(b,b,new Criteria(40.0,20.0,null),"unknown"));
        assertEquals("fast",rank(input,Weights.normalized(4,3,3),1).getFirst().option().value());
        var ranking = rank(input,Weights.normalized(4,3,0),20);
        assertEquals(2,ranking.size());
        assertEquals(0,ranking.getFirst().score(),1e-9);
        assertEquals(0,ranking.getFirst().normalized().cost());
        assertEquals(1,ranking.getLast().normalized().distance());
        var ties = List.of(new Option<>(b,b,new Criteria(1.0,1.0,1.0),"b"),
                new Option<>(a,a,new Criteria(1.0,1.0,1.0),"a"));
        assertEquals("a",rank(ties,Weights.normalized(1,1,1),1).getFirst().option().value());
        assertThrows(IllegalArgumentException.class,() -> Weights.normalized(0,0,0));
        assertThrows(IllegalArgumentException.class,() -> Weights.normalized(-1,1,2));
        assertThrows(IllegalArgumentException.class,() -> Weights.normalized(Double.NaN,1,2));
    }
}
