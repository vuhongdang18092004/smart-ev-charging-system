package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.dto.response.StationSuggestionResponse.Mode.*;
import static com.smart.evcharging.backend.service.suggestion.SuggestionAlgorithmsTest.*;
import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.StationSuggestionProperties;
import com.smart.evcharging.backend.repository.StationSuggestionRepository;
import com.smart.evcharging.backend.service.impl.StationSuggestionServiceImpl;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.json.JsonMapper;

class StationSuggestionServiceTest {
    private static final UUID ID = UUID.randomUUID();
    private static final String EMAIL = "driver@example.test";
    private final StationSuggestionRepository repository = mock(StationSuggestionRepository.class);
    private final VietMapClient map = mock(VietMapClient.class);
    private final StationSuggestionServiceImpl service = service(SETTINGS);

    @Test
    void nearbyUsesOnlyInboundRoadLegAndCustomReserve() {
        var station = port(UUID.randomUUID(), new Point(10,106.05), "DC", 60.0, BigDecimal.valueOf(4000));
        var trip = new Trip(A,null,.4,.85,10.0,"{\"d\":4,\"t\":3,\"c\":3}",MODEL,BRAND,
                60,400,.15,7.4,100.0,.2);
        when(repository.hasConnectorTypes(MODEL)).thenReturn(true);
        when(repository.ports(eq(trip),any())).thenReturn(List.of(station));
        when(map.matrix(eq(A),isNull(),anyList())).thenReturn(new Matrix(List.of(new DirectionalLegs(new Leg(8,12),null)),1));
        var result = service.compute(trip,null,Locale.ROOT);
        assertEquals(NEARBY,result.mode());
        assertEquals(72.727,result.tripSummary().initialRangeKm(),.001);
        assertNull(result.tripId());
        assertEquals(8,result.stations().getFirst().totalDistanceKm());
        assertNull(result.stations().getFirst().distanceToDestinationKm());
        verify(map,never()).route(any(),any());
    }

    @Test
    void enoughBatterySearchesDestinationOutsideCorridorWithoutMatrix() {
        var nearby = port(UUID.randomUUID(),new Point(10.12,108),"DC",60.0,BigDecimal.valueOf(5000));
        prepare(.95,220,List.of(nearby));
        var input = trip(.95,60,400,.15);
        assertTrue(service.compute(withRadius(input, B, null), null, Locale.ROOT).stations().isEmpty());
        when(repository.ownedTrip(ID,EMAIL)).thenReturn(Optional.of(withRadius(input, B, 15.0)));
        var result = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(NO_CHARGE_REQUIRED,result.mode());
        assertEquals(1,result.stations().size());
        assertEquals("APPROXIMATE",result.stations().getFirst().feasibilityStatus());
        assertNull(result.stations().getFirst().driveTimeMin());
        verify(map,never()).matrix(any(),any(),anyList());
    }

    @Test
    void singleStopUsesDirectionalDistancesAndSkipsUnreachablePorts() {
        var reachable = port(UUID.randomUUID(),new Point(10,106.04),"DC",80.0,BigDecimal.valueOf(5000));
        var unreachable = port(UUID.randomUUID(),new Point(10,106.06),"DC",90.0,BigDecimal.valueOf(5000));
        prepare(.4,260,List.of(reachable,unreachable));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(75,60),new Leg(195,140)),
                new DirectionalLegs(null,new Leg(195,140))),4));
        var result = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(SINGLE_STOP_POSSIBLE,result.mode());
        var best = result.stations().getFirst();
        assertEquals(reachable.stationId(),best.stationId());
        assertEquals(270,best.totalDistanceKm());
        assertEquals(10,best.detourKm());
        assertEquals(200,best.driveTimeMin());
        assertNull(best.estimatedWaitTimeMin());
        assertEquals(4,result.metadata().matrixElementsRequested());
        assertEquals(1,result.metadata().unreachableCandidates());
    }

    @Test
    void noSingleStopAfterTruncationDoesNotExposeUnverifiedStations() {
        var first = port(UUID.randomUUID(),new Point(10,106.04),"DC",60.0,BigDecimal.ONE);
        var second = port(UUID.randomUUID(),new Point(10,106.06),"DC",60.0,BigDecimal.ONE);
        prepare(.4,260,List.of(first,second));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(120,80),new Leg(160,120))),2));
        var settings = new StationSuggestionProperties(.1,.1,.85,10,5,20,1,9,.001);
        var result = service(settings).suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(NO_FEASIBLE_SINGLE_STOP,result.mode());
        assertTrue(result.metadata().candidateSearchTruncated());
        assertTrue(result.stations().isEmpty());
        assertTrue(result.corridorStations().isEmpty());
        assertFalse(result.manualPlanningRequired());
        verify(map).matrix(eq(A),eq(B),argThat(points -> points.size() == 1));
    }

    @Test
    void planningRequiresPowerEvenWithDistanceOnlyButUnweightedCostCanRemainUnknown() {
        var candidate = port(UUID.randomUUID(),new Point(10,106.04),"DC",null,null);
        prepare(.4,260,List.of(candidate));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(75,60),new Leg(195,140))),2));
        var excluded = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(NO_FEASIBLE_SINGLE_STOP,excluded.mode());
        assertEquals(1,excluded.metadata().unknownChargingTimeOptions());
        assertEquals(1,excluded.metadata().unknownCostOptions());
        Trip t = trip(.4,60,400,.15);
        when(repository.ownedTrip(ID,EMAIL)).thenReturn(Optional.of(new Trip(t.origin(),t.destination(),
                t.initialSoc(),t.targetSoc(),t.searchRadiusKm(),"{\"d\":1,\"t\":0,\"c\":0}",
                t.modelId(),t.brandId(),t.battery(),t.nedcKm(),t.consumption(),t.acPower(),t.dcPower())));
        assertEquals(NO_FEASIBLE_SINGLE_STOP, service.suggest(ID,EMAIL,null,Locale.ROOT).mode());
        when(repository.ports(any(),any())).thenReturn(List.of(port(candidate.stationId(), candidate.point(),"DC",60.,null)));
        var ranked = service.suggest(ID,EMAIL,null,Locale.ROOT).stations().getFirst();
        assertNotNull(ranked.chargeTimeMin());
        assertNotNull(ranked.totalEstimatedTimeMin());
        assertNull(ranked.estimatedCostVnd());
        assertEquals(0,ranked.wsmScore());
    }

    @Test
    void directTripRanksOnlyReachableStationsWithinDestinationRadius() {
        var close = port(UUID.randomUUID(),new Point(10.01,108),"DC",60.0,BigDecimal.valueOf(5000));
        var far = port(UUID.randomUUID(),new Point(10.08,108),"DC",60.0,BigDecimal.valueOf(5000));
        var origin = port(UUID.randomUUID(),A,"DC",60.0,BigDecimal.valueOf(5000));
        prepare(.95,220,List.of(origin,far,close));
        var input = withRadius(trip(.95,60,400,.15), B, 10.0);
        var result = service.compute(input,null,Locale.ROOT);
        assertEquals(NO_CHARGE_REQUIRED,result.mode());
        assertEquals(2,result.stations().size());
        assertEquals(close.stationId(),result.stations().getFirst().stationId());
        assertEquals(List.of(A,B),result.polyline());
        when(map.route(A,B)).thenReturn(new Route(309,120,List.of(A,B)));
        var empty = service.compute(input,null,Locale.ROOT);
        assertEquals(NO_CHARGE_REQUIRED,empty.mode());
        assertTrue(empty.stations().isEmpty());
        assertEquals(2,empty.metadata().energyRejectedCandidates());
        verify(map,never()).matrix(any(),any(),anyList());
    }

    @Test
    void longRouteKeepsAllCorridorStationsWithoutMatrixLimit() {
        var ports = java.util.stream.IntStream.range(0,80)
                .mapToObj(i -> port(UUID.randomUUID(),new Point(10,106 + i / 40.0),"DC",60.0,null)).toList();
        prepare(.4,410,ports);
        var result = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(MULTI_STOP_REQUIRED,result.mode());
        assertEquals(80,result.corridorStations().size());
        assertNotNull(result.batteryReservePoint());
        verify(map).route(A,B);
        verify(map,never()).matrix(any(),any(),anyList());
    }

    @Test
    void degenerateLongRouteFailsBeforeLoadingStationsOrMatrix() {
        prepare(.4,410,List.of());
        when(map.route(A,B)).thenReturn(new Route(410,180,List.of(A,A)));
        var error = assertThrows(CustomBusinessException.class,() -> service.suggest(ID,EMAIL,null,Locale.ROOT));
        assertEquals(ErrorCodes.SUGGESTION_MAP_INVALID,error.getCode());
        assertEquals(HttpStatus.BAD_GATEWAY,error.getStatus());
        verify(map,never()).matrix(any(),any(),anyList());
        verify(repository,never()).ports(any(),any());
    }

    @Test
    void multiStopAndLowBatteryKeepCorridorWithoutMatrix() {
        var later = port(UUID.randomUUID(),new Point(10,107.8),"DC",60.0,null);
        prepare(.4,410,List.of(later));
        var result = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(MULTI_STOP_REQUIRED,result.mode());
        assertTrue(result.manualPlanningRequired());
        assertEquals(2,result.tripSummary().minimumChargingStops());
        assertEquals(later.stationId(),result.corridorStations().getFirst().stationId());
        assertNull(result.corridorStations().getFirst().socOnDeparture());
        assertEquals(109.09,result.batteryReservePoint().distanceAlongRouteKm(),.01);
        prepare(.1,410,List.of(later));
        assertEquals(INSUFFICIENT_INITIAL_RANGE,service.suggest(ID,EMAIL,null,Locale.ROOT).mode());
        verify(map,never()).matrix(any(),any(),anyList());
    }

    @Test
    void includesNearbyStationExactlyAtBoundary() {
        var point = new Point(10,106.05);
        var station = port(UUID.randomUUID(), point, "DC", 60.0, BigDecimal.valueOf(4000));
        double radius = CorridorFilter.distance(A, point);
        Trip input = trip(.4, 60, 400, .15);
        when(repository.hasConnectorTypes(MODEL)).thenReturn(true);
        when(repository.ports(any(),any())).thenReturn(List.of(station));
        when(map.matrix(eq(A),isNull(),anyList())).thenReturn(new Matrix(List.of(new DirectionalLegs(new Leg(8,12),null)),1));
        assertEquals(1, service.compute(withRadius(input, null, radius), null, Locale.ROOT).stations().size());
        assertTrue(service.compute(withRadius(input, null, Math.nextDown(radius)), null, Locale.ROOT).stations().isEmpty());
    }

    @Test
    void oneStopSearchesFromOriginWhileMultiStopKeepsCorridor() {
        var corridor = port(UUID.randomUUID(), new Point(10.11,106.5), "DC", 60.0, BigDecimal.valueOf(4000));
        var behindOrigin = port(UUID.randomUUID(), new Point(10,105.88), "DC", 60.0, BigDecimal.valueOf(4000));
        prepare(.4,260,List.of(corridor, behindOrigin));
        when(map.matrix(eq(A),eq(B),eq(List.of(behindOrigin.point())))).thenReturn(
                new Matrix(List.of(new DirectionalLegs(new Leg(20,30),new Leg(260,200))),2));
        var input = trip(.4,60,400,.15);
        var empty = service.compute(withRadius(input, B, 10.0), null, Locale.ROOT);
        assertEquals(NO_FEASIBLE_SINGLE_STOP, empty.mode());
        verify(map, never()).matrix(any(), any(), anyList());
        var single = service.compute(withRadius(input, B, 15.0), null, Locale.ROOT);
        assertEquals(SINGLE_STOP_POSSIBLE, single.mode());
        assertEquals(behindOrigin.stationId(), single.stations().getFirst().stationId());

        when(map.route(A,B)).thenReturn(new Route(410,180,List.of(A,B)));
        var multi = service.compute(withRadius(input, B, 15.0), null, Locale.ROOT);
        assertEquals(MULTI_STOP_REQUIRED, multi.mode());
        assertTrue(multi.corridorStations().stream().anyMatch(station -> station.stationId().equals(corridor.stationId())));
        verify(map, times(1)).matrix(any(), any(), anyList());
    }

    @Test
    void oneStopCapsRadiusAtInitialRangeIncludingEqualRadius() {
        var inside = port(UUID.randomUUID(), new Point(10,106.05), "DC", 60.0, BigDecimal.ONE);
        var outside = port(UUID.randomUUID(), new Point(10,106.13), "DC", 60.0, BigDecimal.ONE);
        prepare(.125,260,List.of(inside, outside));
        var input = trip(.125,60,400,.15);
        double range = RangeCalculator.calculate(input, SETTINGS).initialRange();
        when(map.matrix(eq(A),eq(B),eq(List.of(inside.point())))).thenReturn(
                new Matrix(List.of(new DirectionalLegs(new Leg(8,12),new Leg(255,200))),2));
        var capped = service.compute(withRadius(input, B, 20.0), null, Locale.ROOT);
        var equal = service.compute(withRadius(input, B, range), null, Locale.ROOT);
        assertEquals(SINGLE_STOP_POSSIBLE, capped.mode());
        assertEquals(inside.stationId(), capped.stations().getFirst().stationId());
        assertEquals(1, equal.stations().size());
        verify(repository, times(2)).ports(any(), eq(CorridorFilter.bounds(List.of(A), range)));
    }

    @Test
    void oneStopRanksOnlyStationsWithBothRoadLegsInRange() {
        var points = List.of(new Point(10,106.01), new Point(10,106.02), new Point(10,106.03), new Point(10,106.04));
        var ports = points.stream().map(point -> port(UUID.randomUUID(), point, "DC", 60.0, BigDecimal.ONE)).toList();
        prepare(.4,260,ports);
        when(map.matrix(eq(A),eq(B),eq(points))).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(115,90),new Leg(240,180)),
                new DirectionalLegs(new Leg(10,10),new Leg(280,210)),
                new DirectionalLegs(new Leg(15,12),new Leg(265,200)),
                new DirectionalLegs(new Leg(20,15),new Leg(270,205))),8));
        var result = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(SINGLE_STOP_POSSIBLE,result.mode());
        assertEquals(2,result.metadata().energyRejectedCandidates());
        assertEquals(List.of(ports.get(2).stationId(), ports.get(3).stationId()),
                result.stations().stream().map(station -> station.stationId()).toList());
    }

    private static Trip withRadius(Trip input, Point destination, Double radius) {
        return new Trip(input.origin(), destination, input.initialSoc(), input.targetSoc(), radius, input.weights(),
                input.modelId(), input.brandId(), input.battery(), input.nedcKm(), input.consumption(),
                input.acPower(), input.dcPower(), input.reserveSoc());
    }

    @Test
    void rejectsInvalidOrUnownedTripsBeforeRequestingRoute() {
        when(repository.ownedTrip(ID,EMAIL)).thenReturn(Optional.empty())
                .thenReturn(Optional.of(trip(.4,0,0,null)))
                .thenReturn(Optional.of(trip(.4,60,400,.15)));
        assertEquals(HttpStatus.NOT_FOUND,assertThrows(CustomBusinessException.class,
                () -> service.suggest(ID,EMAIL,null,Locale.ROOT)).getStatus());
        assertEquals(ErrorCodes.SUGGESTION_VEHICLE_INVALID,assertThrows(CustomBusinessException.class,
                () -> service.suggest(ID,EMAIL,null,Locale.ROOT)).getCode());
        assertEquals(ErrorCodes.SUGGESTION_COMPATIBILITY_UNKNOWN,assertThrows(CustomBusinessException.class,
                () -> service.suggest(ID,EMAIL,null,Locale.ROOT)).getCode());
        verifyNoInteractions(map);
    }

    @Test
    void propagatesProviderFailureWithoutFallbackSuggestions() {
        prepare(.4,260,List.of());
        when(map.route(A,B)).thenThrow(new CustomBusinessException(ErrorCodes.SUGGESTION_MAP_TIMEOUT,HttpStatus.GATEWAY_TIMEOUT));
        assertEquals(HttpStatus.GATEWAY_TIMEOUT,assertThrows(CustomBusinessException.class,
                () -> service.suggest(ID,EMAIL,null,Locale.ROOT)).getStatus());
        verify(map,never()).matrix(any(),any(),anyList());
    }

    private static Port connector(UUID station, Point point, int id, String status, String current, Double power) {
        return new Port(station, "Reference", "Fixture", point, BigDecimal.valueOf(4000), "open", station,
                "Operator", new UUID(0, id), status, power, UUID.randomUUID(), "TEST", "Fixture", current);
    }

    @Test
    void planningChoosesByEffectivePowerThenIdRegardlessOfOccupancy() {
        var station = UUID.randomUUID();
        var point = new Point(10,106.04);
        var car = new Trip(A,B,.4,.85,10.,trip(.4,60,400,.15).weights(),MODEL,BRAND,60,400,.15,7.4,150.);
        prepare(.4,260,List.of());
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(75,60),new Leg(195,140))),2));
        var fast = connector(station,point,2,"occupied","DC",120.);
        var slow = connector(station,point,1,"available","DC",60.);
        var ac = connector(station,point,3,"available","AC",250.);
        when(repository.ports(any(),any())).thenReturn(List.of(ac,slow,fast));
        var best = service.compute(car,null,Locale.ROOT).stations().getFirst();
        assertEquals(fast.connectorId(),best.recommendedConnector().id());
        assertEquals(120.,best.effectiveChargingPowerKw());
        assertEquals(3,best.compatibleConnectorCount());
        assertEquals(2,best.availableCompatibleConnectorCount());
        assertEquals(best.energyNeededKwh()/120*60,best.chargeTimeMin(),1e-9);
        assertEquals(200+best.chargeTimeMin(),best.rawCriteria().time(),1e-9);
        assertEquals(0., best.wsmScore());
        verify(map).route(A,B);
        verify(map).matrix(eq(A),eq(B),eq(List.of(point)));

        var capped = new Trip(A,B,.4,.85,10.,car.weights(),MODEL,BRAND,60,400,.15,7.4,120.);
        for (String state : List.of("occupied","available")) {
            var first = connector(station,point,1,state,"DC",180.);
            var second = connector(station,point,2,"available","DC",120.);
            when(repository.ports(any(),any())).thenReturn(List.of(second,first));
            var tie = service.compute(capped,null,Locale.ROOT).stations().getFirst();
            assertEquals(first.connectorId(),tie.recommendedConnector().id());
            assertEquals(120.,tie.effectiveChargingPowerKw());
            assertEquals(best.socAtDestination(), tie.socAtDestination());
        }
        when(repository.ports(any(),any())).thenReturn(List.of(ac));
        assertEquals(7.4,service.compute(car,null,Locale.ROOT).stations().getFirst().effectiveChargingPowerKw());
        var free = connector(station,point,4,"available","DC",150.);
        when(repository.ports(any(),any())).thenReturn(List.of(fast,free));
        assertEquals(free.connectorId(), service.compute(car,null,Locale.ROOT).stations().getFirst().recommendedConnector().id());
    }

    @Test
    void singleStopNormalizesOnlyTheSelectedConnectorPerStation() {
        var station = UUID.randomUUID();
        var point = new Point(10,106.04);
        var slow = connector(station,point,1,"available","DC",40.);
        var fast = connector(station,point,2,"occupied","DC",80.);
        var other = connector(UUID.randomUUID(),point,3,"available","DC",60.);
        prepare(.4,260,List.of(slow,fast,other));
        var legs = new DirectionalLegs(new Leg(75,60),new Leg(195,140));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(legs,legs),4));
        var result = service.compute(trip(.4,60,400,.15),null,Locale.ROOT);
        assertEquals(SINGLE_STOP_POSSIBLE,result.mode());
        assertEquals(2,result.stations().size());
        assertEquals(fast.connectorId(),result.stations().getFirst().recommendedConnector().id());
        assertEquals(0.,result.stations().getFirst().normalizedCriteria().time());
        assertEquals(1.,result.stations().getLast().normalizedCriteria().time());
        verify(map).matrix(eq(A),eq(B),anyList());
    }

    @Test
    void immediateModesKeepAllOptionsForNormalization() {
        for (boolean nearby : List.of(true,false)) {
            var station = UUID.randomUUID();
            var p = nearby ? new Point(10,106.04) : new Point(10,108.04);
            var slow = connector(station,p,1,"available","DC",40.);
            var fast = connector(station,p,2,"occupied","DC",80.);
            var other = connector(UUID.randomUUID(),p,3,"available","DC",60.);
            prepare(.95,220,List.of(slow,fast,other));
            var trip = withRadius(trip(.95,60,400,.15), nearby ? null : B, 10.);
            var leg = new DirectionalLegs(new Leg(5,10),null);
            when(map.matrix(eq(A),isNull(),anyList())).thenReturn(new Matrix(List.of(leg,leg),2));
            var result = service.compute(trip,null,Locale.ROOT);
            assertEquals(nearby ? NEARBY : NO_CHARGE_REQUIRED,result.mode());
            var item = result.stations().stream().filter(r -> r.stationId().equals(station)).findFirst().orElseThrow();
            assertEquals(1,item.availableCompatibleConnectorCount());
            assertEquals(2,item.compatibleConnectorCount());
            var second = result.stations().stream().filter(r -> r.stationId().equals(other.stationId())).findFirst().orElseThrow();
            if (!nearby) assertEquals(1./3,second.normalizedCriteria().time(),1e-8);
            else assertEquals(slow.connectorId(),item.recommendedConnector().id());
        }
    }

    private void prepare(double soc, double km, List<Port> ports) {
        when(repository.ownedTrip(ID,EMAIL)).thenReturn(Optional.of(trip(soc,60,400,.15)));
        when(repository.hasConnectorTypes(MODEL)).thenReturn(true);
        when(repository.ports(any(),any())).thenReturn(ports);
        when(map.route(A,B)).thenReturn(new Route(km,120,List.of(A,B)));
    }

    private StationSuggestionServiceImpl service(StationSuggestionProperties properties) {
        var messages = new StaticMessageSource();
        messages.setUseCodeAsDefaultMessage(true);
        var memberships = mock(com.smart.evcharging.backend.service.MembershipService.class);
        when(memberships.withSuggestionQuota(anyString(), any())).thenAnswer(call ->
                call.<java.util.function.Supplier<?>>getArgument(1).get());
        return new StationSuggestionServiceImpl(repository,map,properties,JsonMapper.builder().build(),messages, memberships);
    }
}
