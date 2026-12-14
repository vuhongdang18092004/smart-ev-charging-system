package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionAlgorithmsTest.*;
import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.controller.TripWorkflowController;
import com.smart.evcharging.backend.dto.request.StationSuggestionRequest;
import com.smart.evcharging.backend.dto.request.TripPlanRequest;
import com.smart.evcharging.backend.dto.response.TripWorkflowResponse.*;
import com.smart.evcharging.backend.repository.SavedTripRepository;
import com.smart.evcharging.backend.repository.StationSuggestionRepository;
import com.smart.evcharging.backend.service.MembershipService;
import com.smart.evcharging.backend.service.impl.StationSuggestionServiceImpl;
import com.smart.evcharging.backend.service.impl.TripWorkflowServiceImpl;
import java.math.BigDecimal;
import java.util.*;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;
import tools.jackson.databind.json.JsonMapper;

class StationRoutePreviewTest {
    final StationSuggestionRepository repo = mock(StationSuggestionRepository.class);
    final SavedTripRepository saved = mock(SavedTripRepository.class);
    final MembershipService membership = mock(MembershipService.class);
    final VietMapClient map = mock(VietMapClient.class);
    final JsonMapper json = JsonMapper.builder().build();
    final TripWorkflowServiceImpl service = new TripWorkflowServiceImpl(repo, saved,
            new StationSuggestionServiceImpl(repo, map, SETTINGS, json, mock(MessageSource.class), membership),
            SETTINGS, map, json);
    final UUID stationId = UUID.randomUUID();
    final String driver = "driver";
    Port port;
    long initialCalls;
    long initialMatrices;

    long routes() {
        return mockingDetails(map).getInvocations().stream()
                .filter(call -> call.getMethod().getName().equals("route")).count();
    }

    TripPlanRequest.StationRoute session(Point destination, Point station, double distance, Port... additional) {
        when(map.routeTimeout()).thenReturn(java.time.Duration.ofSeconds(5));
        var trip = new Trip(A, destination, .4, .85, 10., "{\"d\":4,\"t\":3,\"c\":3}",
                MODEL, BRAND, 60, 400, .15, 7.4, 100.);
        port = port(stationId, station, "DC", 60., BigDecimal.TEN);
        var request = new StationSuggestionRequest(UUID.randomUUID(), new StationSuggestionRequest.Coordinates(10.,106.,null),
                destination == null ? null : new StationSuggestionRequest.Coordinates(10.,108.,null), .4,.85,.1,null,10.,5);
        when(repo.fromOwnedVehicle(eq(driver), eq(request), anyString())).thenReturn(Optional.of(trip));
        when(repo.hasConnectorTypes(MODEL)).thenReturn(true);
        var available = new ArrayList<>(List.of(port));
        available.addAll(List.of(additional));
        when(repo.ports(eq(trip), any())).thenReturn(available);
        when(repo.portsAtStation(eq(trip), eq(stationId), any())).thenReturn(List.of(port));
        when(membership.withSuggestionQuota(eq(driver), any())).thenAnswer(i -> i.getArgument(1, Supplier.class).get());
        when(map.route(A, B)).thenReturn(new Route(distance, 75, List.of(A, B)));
        when(map.matrix(eq(A), eq(destination), anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(5, 10), destination == null ? null : new Leg(120, 80))), 2));
        var result = service.suggest(driver, request, Locale.ROOT);
        initialCalls = routes();
        initialMatrices = mockingDetails(map).getInvocations().stream()
                .filter(call -> call.getMethod().getName().equals("matrix")).count();
        clearInvocations(map, membership);
        return new TripPlanRequest.StationRoute(result.suggestionId(), stationId);
    }

    @Test
    void nearbyUsesAuthenticatedOriginWithoutRankingQuotaOrSave() {
        var s = new Point(10, 106.01);
        var request = session(null, s, 0);
        assertEquals(0, initialCalls);
        assertEquals(1, initialMatrices);
        when(map.route(A, s)).thenReturn(new Route(5, 10, List.of(A, s)));
        var result = new TripWorkflowController(service).stationRoute(() -> driver, request).getBody().data();
        assertEquals(Segment.ORIGIN_TO_STATION, result.segment());
        assertEquals(List.of(A, s), result.polyline());
        assertTrue(result.energyFeasible());
        verify(map).route(A, s);
        verify(map, atLeastOnce()).routeTimeout();
        verifyNoMoreInteractions(map);
        verifyNoInteractions(membership, saved);
    }

    @Test
    void extensionChecksRoadDistanceAgainstRemainingSocAndReusesBase() {
        var s = new Point(10, 108.01);
        var request = session(B, s, 100);
        when(map.route(B, s)).thenReturn(new Route(5, 10, List.of(B, s)), new Route(15, 20, List.of(B, s)));
        var route = service.stationRoute(driver, request);
        assertTrue(route.energyFeasible());
        assertEquals(105, route.totalDistanceKm());
        assertEquals(85, route.totalDriveTimeMin());
        assertEquals(.4 - 105 * .165 / 60, route.socOnArrival(), 1e-8);
        assertTrue(service.stationRoute(driver, request).energyFeasible());
        verify(map).route(B, s);
        request = session(B, s, 100);
        assertFalse(service.stationRoute(driver, request).energyFeasible());
        var plan = service.preview(driver, new TripPlanRequest(request.suggestionId(), TripPlanRequest.Source.suggested, List.of()));
        assertEquals(List.of(A, B), plan.polyline());
        verify(map).route(B, s);
        verify(map, atLeastOnce()).routeTimeout();
        verifyNoMoreInteractions(map);
        verifyNoInteractions(membership, saved);
    }

    @Test
    void rejectsForeignMissingUnlistedAndClosedBeforeRouting() {
        var request = session(null, new Point(10, 106.01), 0);
        assertEquals(404, assertThrows(CustomBusinessException.class, () -> service.stationRoute("other", request)).getStatus().value());
        assertEquals(404, assertThrows(CustomBusinessException.class, () -> service.stationRoute(driver,
                new TripPlanRequest.StationRoute(UUID.randomUUID(), stationId))).getStatus().value());
        assertThrows(CustomBusinessException.class, () -> service.stationRoute(driver,
                new TripPlanRequest.StationRoute(request.suggestionId(), UUID.randomUUID())));
        when(repo.portsAtStation(any(), any(), any())).thenReturn(List.of());
        assertThrows(CustomBusinessException.class, () -> service.stationRoute(driver, request));
        verifyNoInteractions(map, membership, saved);
    }

    @Test
    void singleUsesTwoLegsAndOnlyCompatibleConnectors() {
        var s = new Point(10, 106.01);
        var slower = port(stationId, s, "DC", 25., BigDecimal.valueOf(30));
        var request = session(B, s, 120, slower);
        assertEquals(1, initialCalls);
        assertEquals(1, initialMatrices);
        assertThrows(CustomBusinessException.class, () -> service.stationRoute(driver, request));
        when(map.route(A, s)).thenReturn(new Route(5, 10, List.of(A, s)));
        when(map.route(s, B)).thenReturn(new Route(120, 80, List.of(s, B)));
        var plan = service.preview(driver, new TripPlanRequest(request.suggestionId(), TripPlanRequest.Source.suggested,
                List.of(new TripPlanRequest.Stop(stationId, port.connectorId()))));
        assertEquals(125, plan.distanceKm());
        when(repo.portsAtStation(any(), eq(stationId), eq(slower.connectorId()))).thenReturn(List.of(slower));
        var changed = service.preview(driver, new TripPlanRequest(request.suggestionId(), TripPlanRequest.Source.suggested,
                List.of(new TripPlanRequest.Stop(stationId, slower.connectorId()))));
        assertNotEquals(plan.planId(), changed.planId());
        assertEquals(plan.destinationSoc(), changed.destinationSoc());
        assertTrue(changed.chargingMinutes() > plan.chargingMinutes());
        assertTrue(changed.costVnd().compareTo(plan.costVnd()) > 0);
        assertThrows(CustomBusinessException.class, () -> service.preview(driver, new TripPlanRequest(
                request.suggestionId(), TripPlanRequest.Source.suggested, List.of(new TripPlanRequest.Stop(stationId, UUID.randomUUID())))));
        verify(map).route(A, s);
        verify(map).route(s, B);
        verify(map, atLeastOnce()).routeTimeout();
        verifyNoMoreInteractions(map);
        verifyNoInteractions(saved, membership);
    }

    @Test
    void readsDoNotExtendTheTenMinuteSession() {
        var s = new Point(10, 106.01);
        var request = session(null, s, 0);
        when(map.route(A, s)).thenReturn(new Route(5, 10, List.of(A, s)));
        var now = java.time.Instant.now();
        var before = now.plusSeconds(590);
        var after = now.plusSeconds(601);
        try (var time = mockStatic(java.time.Instant.class)) {
            time.when(java.time.Instant::now).thenReturn(before, after);
            assertTrue(service.stationRoute(driver, request).energyFeasible());
            assertEquals(404, assertThrows(CustomBusinessException.class,
                    () -> service.stationRoute(driver, request)).getStatus().value());
        }
        verify(map).route(A, s);
    }

    @Test
    void limitsProviderCalls() {
        var s = new Point(10, 106.01);
        var request = session(null, s, 0);
        when(map.route(A, s)).thenReturn(new Route(5, 10, List.of(A, s)));
        for (int i = 0; i < 30; i++) service.stationRoute(driver, request);
        assertEquals(429, assertThrows(CustomBusinessException.class, () -> service.stationRoute(driver, request)).getStatus().value());
        verify(map).route(A, s);
    }

    private Progress progress(UUID id, TripPlanRequest.ProgressStop... stops) {
        return service.progress(driver, new TripPlanRequest.Progress(id, TripPlanRequest.Source.manual, List.of(stops)));
    }

    @Test
    void manualPartialCompleteEditAndSaveUseOnlyVerifiedLegs() {
        var first = new Point(10, 106.4);
        var second = new Point(10, 107.6);
        var id = session(B, first, 500).suggestionId();
        var other = port(UUID.randomUUID(), second, "DC", 70., BigDecimal.TEN);
        var alt = port(other.stationId(), second, "DC", 35., BigDecimal.TEN);
        var one = new TripPlanRequest.ProgressStop(stationId, null);
        var two = new TripPlanRequest.ProgressStop(other.stationId(), null);
        when(repo.portsAtStation(any(), eq(other.stationId()), isNull())).thenReturn(List.of(other));
        when(repo.portsAtStation(any(), eq(other.stationId()), eq(alt.connectorId()))).thenReturn(List.of(alt));
        when(map.route(A, first)).thenReturn(new Route(90, 60, List.of(A, first)));
        when(map.route(first, B)).thenReturn(new Route(410, 300, List.of(first, B)));
        when(map.route(first, second)).thenReturn(new Route(230, 180, List.of(first, second)));
        when(map.route(second, B)).thenReturn(new Route(180, 120, List.of(second, B)));
        when(map.route(A, second)).thenReturn(new Route(320, 240, List.of(A, second)));
        var partial = progress(id, one);
        assertEquals(1, partial.stops().size());
        assertNull(partial.blockedStation());
        assertNull(partial.preview());
        assertEquals(410, partial.lastLeg().distanceKm());
        assertEquals(500, partial.lastLeg().totalDistanceKm());
        assertEquals(410 - partial.remainingRangeKm(), partial.lastLeg().excessKm(), 1e-8);
        assertEquals(partial.reachable().getLast(), partial.beyondReserve().getFirst());
        var complete = progress(id, one, two);
        var plan = complete.preview();
        assertEquals(2, plan.stops().size());
        assertEquals(180, complete.lastLeg().distanceKm());
        assertEquals(120, complete.lastLeg().drivingMinutes());
        assertEquals(plan.destinationSoc(), complete.lastLeg().arrivalSoc());
        assertTrue(complete.beyondReserve().isEmpty());
        assertEquals(plan.polyline(), complete.reachable());
        assertEquals(500, plan.distanceKm());
        var changed = progress(id, one, new TripPlanRequest.ProgressStop(other.stationId(), alt.connectorId()));
        assertTrue(changed.preview().chargingMinutes() > plan.chargingMinutes());
        assertNull(progress(id, one).preview());
        var blocked = progress(id, two, one);
        assertEquals(other.stationName(), blocked.blockedStation());
        assertTrue(blocked.stops().isEmpty());
        assertEquals(320, blocked.lastLeg().distanceKm());
        assertNull(blocked.preview());
        assertThrows(CustomBusinessException.class, () -> progress(id, one, one));
        assertThrows(CustomBusinessException.class, () -> progress(id, one,
                new TripPlanRequest.ProgressStop(other.stationId(), UUID.randomUUID())));
        when(repo.portsAtStation(any(), eq(other.stationId()), eq(alt.connectorId()))).thenReturn(List.of());
        assertThrows(CustomBusinessException.class, () -> progress(id, one,
                new TripPlanRequest.ProgressStop(other.stationId(), alt.connectorId())));
        // A changed station location must not reuse the old leg.
        var moved = new Point(10, 107.60000001);
        var relocated = port(other.stationId(), moved, "DC", 70., BigDecimal.TEN);
        when(repo.portsAtStation(any(), eq(other.stationId()), isNull())).thenReturn(List.of(relocated));
        when(map.route(first, moved)).thenThrow(new VietMapClient.ProviderQuotaExceeded());
        assertEquals("error.trip-map-quota", assertThrows(CustomBusinessException.class, () -> progress(id, one, two)).getCode());
        assertThrows(CustomBusinessException.class, () -> service.save(driver, id));
        assertThrows(CustomBusinessException.class, () -> service.save("other", plan.planId()));
        verifyNoInteractions(saved, membership);
        var receipt = new Saved(UUID.randomUUID(), UUID.randomUUID());
        when(saved.save(eq(driver), any(), any(), eq(plan), isNull(), isNull(), any(), anyDouble(), anyDouble(), anyDouble()))
                .thenReturn(receipt);
        var legs = org.springframework.test.util.ReflectionTestUtils.getField(service, "legs");
        java.util.function.LongSupplier future = () -> System.nanoTime() + java.time.Duration.ofMinutes(6).toNanos();
        org.springframework.test.util.ReflectionTestUtils.setField(legs, "ticker", future);
        org.springframework.test.util.ReflectionTestUtils.invokeMethod(legs, "purge");
        long beforeSave = routes();
        assertEquals(receipt, service.save(driver, plan.planId()));
        assertEquals(beforeSave, routes());
        assertEquals(receipt, service.save(driver, plan.planId()));
        verify(saved).save(eq(driver), any(), any(), eq(plan), isNull(), isNull(), any(), anyDouble(), anyDouble(), anyDouble());
        var later = java.time.Instant.now().plusSeconds(601);
        try (var clock = mockStatic(java.time.Instant.class)) {
            clock.when(java.time.Instant::now).thenReturn(later);
            assertEquals(404, assertThrows(CustomBusinessException.class, () -> service.save(driver,
                    changed.preview().planId())).getStatus().value());
            assertEquals(404, assertThrows(CustomBusinessException.class, () -> progress(id, one)).getStatus().value());
        }
    }

    @Test void threeStopsMatchIndependentEnergyAndCostLedger() {
        var vehicle = new Trip(A, B, .8, .8, 10., trip(.8,60,400,.18).weights(),
                MODEL, BRAND, 60, 400, .18 / 1.1, 7.4, 120., .1);
        var request = new StationSuggestionRequest(UUID.randomUUID(), new StationSuggestionRequest.Coordinates(10.,106.,null),
                new StationSuggestionRequest.Coordinates(10.,108.,null), .8,.8,.1,null,10.,5);
        var points = List.of(A, new Point(10,106.5), new Point(10,107), new Point(10,107.5), B);
        var ports = points.subList(1,4).stream().map(p ->
                port(UUID.randomUUID(), p, "DC", 150., BigDecimal.valueOf(4000))).toList();
        when(repo.fromOwnedVehicle(eq(driver), eq(request), anyString())).thenReturn(Optional.of(vehicle));
        when(repo.hasConnectorTypes(MODEL)).thenReturn(true);
        when(repo.ports(eq(vehicle), any())).thenReturn(ports);
        when(membership.withSuggestionQuota(eq(driver), any())).thenAnswer(i -> i.getArgument(1, Supplier.class).get());
        when(map.routeTimeout()).thenReturn(java.time.Duration.ofSeconds(5));
        when(map.route(A,B)).thenReturn(new Route(630,420,points));
        var result = service.suggest(driver, request, Locale.ROOT);
        var id = result.suggestionId();
        double[] km = {200,150,180,100}, drive = {140,100,120,60};
        double[] arrivals = {.20,.35,.26}, energy = {36,27,32.4}, minutes = {18,13.5,16.2};
        double[] costs = {144000,108000,129600};
        for (int i=0; i<4; i++) {
            var from = points.get(i);
            var to = points.get(i+1);
            when(map.route(from,to)).thenReturn(new Route(km[i],drive[i],List.of(from,to)));
        }
        when(map.route(points.get(1),B)).thenReturn(new Route(430,280,points.subList(1,5)));
        when(map.route(points.get(2),B)).thenReturn(new Route(280,180,points.subList(2,5)));
        var selected = new ArrayList<TripPlanRequest.ProgressStop>();
        for (int i=0; i<3; i++) {
            var p = ports.get(i);
            when(repo.portsAtStation(eq(vehicle),eq(p.stationId()),any())).thenReturn(List.of(p));
            selected.add(new TripPlanRequest.ProgressStop(p.stationId(),null));
            var state = progress(id,selected.toArray(TripPlanRequest.ProgressStop[]::new));
            assertNull(state.blockedStation());
            assertEquals(i+1,state.stops().size());
            var stop = state.stops().get(i);
            assertEquals(p.connectorId(),stop.connectorId());
            selected.set(i,new TripPlanRequest.ProgressStop(p.stationId(),stop.connectorId()));
            assertEquals(arrivals[i],stop.arrivalSoc(),1e-9);
            assertEquals(.8,stop.departureSoc(),1e-9);
            assertEquals(120,stop.powerKw());
            assertEquals(energy[i],stop.energyKwh(),1e-9);
            assertEquals(minutes[i],stop.chargingMinutes(),1e-9);
            assertEquals(costs[i],stop.costVnd().doubleValue(),1e-6);
            if (i<2) {
                assertNull(state.preview());
                assertFalse(state.beyondReserve().isEmpty());
            } else {
                var plan = state.preview();
                assertEquals(state.stops(),plan.stops());
                assertEquals(630,plan.distanceKm());
                assertEquals(420,plan.drivingMinutes());
                assertEquals(47.7,plan.chargingMinutes(),1e-9);
                assertEquals(467.7,plan.estimatedMinutes(),1e-9);
                assertEquals(95.4,plan.energyKwh(),1e-9);
                assertEquals(381600,plan.costVnd().doubleValue(),1e-6);
                assertEquals(.5,plan.destinationSoc(),1e-9);
            }
        }
        assertEquals(7,routes());
        var auto = ports.stream().map(p -> new TripPlanRequest.ProgressStop(p.stationId(),null))
                .toArray(TripPlanRequest.ProgressStop[]::new);
        assertNotNull(progress(id,auto).preview());
        assertEquals(7,routes());
        verify(map,never()).matrix(any(),any(),anyList());
    }

    @Test void compareProviderCallsWithAndWithoutStorage() {
        var cold = new StationRoutePreviewTest();
        var legs = org.springframework.test.util.ReflectionTestUtils.getField(cold.service, "legs");
        org.springframework.test.util.ReflectionTestUtils.setField(legs, "budget", 0L);
        var baseline = cold.workflow(false);
        var cached = workflow(true);
        System.out.println("Route benchmark baseline=" + baseline + " cached=" + cached);
        assertEquals(List.of(1L,2L,3L,4L,4L,3L,3L,0L), baseline);
        assertEquals(List.of(1L,2L,2L,2L,0L,1L,2L,0L), cached);
    }

    private List<Long> workflow(boolean cached) {
        var id = session(B, new Point(10,106.1), 500).suggestionId();
        assertEquals(0, initialMatrices);
        var counts = new ArrayList<Long>();
        counts.add(initialCalls);
        var stops = new ArrayList<TripPlanRequest.ProgressStop>();
        stops.add(new TripPlanRequest.ProgressStop(stationId,null));
        for (int n = 2; n <= 5; n++) {
            var extra = port(UUID.randomUUID(), new Point(10,106 + n * .1), "DC", 70., BigDecimal.TEN);
            when(repo.portsAtStation(any(), eq(extra.stationId()), isNull())).thenReturn(List.of(extra));
            stops.add(new TripPlanRequest.ProgressStop(extra.stationId(),null));
        }
        var s2 = stops.get(1);
        var alt = port(s2.stationId(), new Point(10,106.2), "DC", 30., BigDecimal.valueOf(25));
        when(repo.portsAtStation(any(), eq(s2.stationId()), eq(alt.connectorId()))).thenReturn(List.of(alt));
        doAnswer(inv -> new Route(80, 60, List.of(inv.getArgument(0, Point.class), inv.getArgument(1, Point.class))))
                .when(map).route(any(), any());
        var one = stops.get(0);
        var three = stops.get(2);
        var switched = new TripPlanRequest.ProgressStop(s2.stationId(), alt.connectorId());
        Progress current = null;
        for (var sequence : List.of(List.of(one), List.of(one,s2), List.of(one,s2,three),
                List.of(one,switched,three), List.of(one,three), List.of(three,one))) {
            var previous = current;
            long before = routes();
            current = progress(id, sequence.toArray(TripPlanRequest.ProgressStop[]::new));
            counts.add(routes() - before);
            if (sequence.contains(switched)) {
                assertNotEquals(previous.preview().planId(), current.preview().planId());
                assertTrue(current.preview().chargingMinutes() > previous.preview().chargingMinutes());
                assertTrue(current.preview().costVnd().compareTo(previous.preview().costVnd()) > 0);
            }
        }
        var receipt = new Saved(UUID.randomUUID(), UUID.randomUUID());
        when(saved.save(eq(driver), any(), any(), any(), isNull(), isNull(), any(), anyDouble(), anyDouble(), anyDouble()))
                .thenReturn(receipt);
        long before = routes();
        assertEquals(receipt, service.save(driver, current.preview().planId()));
        counts.add(routes() - before);
        verifyNoInteractions(membership);
        verify(map, never()).matrix(any(), any(), anyList());
        if (cached) {
            for (int n=1; n<=5; n++) {
                before = routes();
                progress(id, stops.subList(0,n).toArray(TripPlanRequest.ProgressStop[]::new));
                assertEquals(n <= 3 ? 0 : 2, routes() - before);
            }
            before = routes();
            for (int i=0; i<4; i++) progress(id, one, i % 2 == 0 ? switched : s2, three);
            assertEquals(before, routes());
            when(repo.portsAtStation(any(), eq(stationId), any())).thenReturn(List.of());
            assertThrows(CustomBusinessException.class, () -> progress(id,one));
            assertEquals(before, routes());
        }
        return counts;
    }

    @Test void manualBudgetAndOwnershipApplyEvenOnHits() {
        var first = new Point(10,106.1);
        var id = session(B, first, 500).suggestionId();
        var stop = new TripPlanRequest.ProgressStop(stationId,null);
        when(map.route(A,first)).thenReturn(new Route(350,100,List.of(A,first)));
        assertThrows(CustomBusinessException.class, () -> service.progress("other",
                new TripPlanRequest.Progress(id, TripPlanRequest.Source.manual, List.of(stop))));
        for (int i=0; i<30; i++) assertNotNull(progress(id,stop).blockedStation());
        assertEquals(429, assertThrows(CustomBusinessException.class, () -> progress(id,stop)).getStatus().value());
        verify(map).route(A,first);
        verifyNoInteractions(membership);
    }
}
