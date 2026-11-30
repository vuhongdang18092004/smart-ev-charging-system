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
        var reachable = port(UUID.randomUUID(),new Point(10,106.5),"DC",80.0,BigDecimal.valueOf(5000));
        var unreachable = port(UUID.randomUUID(),new Point(10,106.7),"DC",90.0,BigDecimal.valueOf(5000));
        prepare(.4,260,List.of(reachable,unreachable));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(75,60),new Leg(195,140)),
                new DirectionalLegs(null,new Leg(195,140))),4));
        var result = service.suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(SINGLE_STOP_POSSIBLE,result.mode());
        var best = result.stations().getFirst();
        assertEquals(reachable.stationId(),best.stationId());
        assertEquals(270,best.totalDistanceKm());
        assertEquals(200,best.driveTimeMin());
        assertNull(best.estimatedWaitTimeMin());
        assertEquals(4,result.metadata().matrixElementsRequested());
        assertEquals(1,result.metadata().unreachableCandidates());
    }

    @Test
    void noSingleStopAfterTruncationReturnsCorridor() {
        var first = port(UUID.randomUUID(),new Point(10,106.5),"DC",60.0,BigDecimal.ONE);
        var second = port(UUID.randomUUID(),new Point(10,106.6),"DC",60.0,BigDecimal.ONE);
        prepare(.4,260,List.of(first,second));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(120,80),new Leg(160,120))),2));
        var settings = new StationSuggestionProperties(.1,.1,.85,10,5,20,1,9,.001);
        var result = service(settings).suggest(ID,EMAIL,null,Locale.ROOT);
        assertEquals(NO_FEASIBLE_SINGLE_STOP,result.mode());
        assertTrue(result.metadata().candidateSearchTruncated());
        assertTrue(result.stations().isEmpty());
        assertEquals(2,result.corridorStations().size());
        verify(map).matrix(eq(A),eq(B),argThat(points -> points.size() == 1));
    }

    @Test
    void unknownMetricsAreExcludedWhenWeightedAndRemainNullOtherwise() {
        var candidate = port(UUID.randomUUID(),new Point(10,106.5),"DC",null,null);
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
        var ranked = service.suggest(ID,EMAIL,null,Locale.ROOT).stations().getFirst();
        assertNull(ranked.chargeTimeMin());
        assertNull(ranked.totalEstimatedTimeMin());
        assertNull(ranked.estimatedCostVnd());
        assertEquals(0,ranked.wsmScore());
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
    void usesSelectedRadiusForOneStopAndMultiStopCorridors() {
        var station = port(UUID.randomUUID(), new Point(10.11,106.5), "DC", 60.0, BigDecimal.valueOf(4000));
        prepare(.4,260,List.of(station));
        when(map.matrix(eq(A),eq(B),anyList())).thenReturn(
                new Matrix(List.of(new DirectionalLegs(new Leg(75,60),new Leg(195,140))),2));
        var input = trip(.4,60,400,.15);
        assertEquals(NO_FEASIBLE_SINGLE_STOP, service.compute(withRadius(input, B, 10.0), null, Locale.ROOT).mode());
        assertEquals(SINGLE_STOP_POSSIBLE, service.compute(withRadius(input, B, 15.0), null, Locale.ROOT).mode());
        when(map.route(A,B)).thenReturn(new Route(410,180,List.of(A,B)));
        assertTrue(service.compute(withRadius(input, B, 10.0), null, Locale.ROOT).corridorStations().isEmpty());
        assertEquals(1, service.compute(withRadius(input, B, 15.0), null, Locale.ROOT).corridorStations().size());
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

    private void prepare(double soc, double km, List<Port> ports) {
        when(repository.ownedTrip(ID,EMAIL)).thenReturn(Optional.of(trip(soc,60,400,.15)));
        when(repository.hasConnectorTypes(MODEL)).thenReturn(true);
        when(repository.ports(any(),any())).thenReturn(ports);
        when(map.route(A,B)).thenReturn(new Route(km,120,List.of(A,B)));
    }

    private StationSuggestionServiceImpl service(StationSuggestionProperties properties) {
        var messages = new StaticMessageSource();
        messages.setUseCodeAsDefaultMessage(true);
        return new StationSuggestionServiceImpl(repository,map,properties,JsonMapper.builder().build(),messages);
    }
}
