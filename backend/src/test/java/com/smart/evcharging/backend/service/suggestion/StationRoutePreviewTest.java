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

    TripPlanRequest.StationRoute session(Point destination, Point station, double distance) {
        var trip = new Trip(A, destination, .4, .85, 10., "{\"d\":4,\"t\":3,\"c\":3}",
                MODEL, BRAND, 60, 400, .15, 7.4, 100.);
        port = port(stationId, station, "DC", 60., BigDecimal.TEN);
        var request = new StationSuggestionRequest(UUID.randomUUID(), new StationSuggestionRequest.Coordinates(10.,106.,null),
                destination == null ? null : new StationSuggestionRequest.Coordinates(10.,108.,null), .4,.85,.1,null,10.,5);
        when(repo.fromOwnedVehicle(eq(driver), eq(request), anyString())).thenReturn(Optional.of(trip));
        when(repo.hasConnectorTypes(MODEL)).thenReturn(true);
        when(repo.ports(eq(trip), any())).thenReturn(List.of(port));
        when(repo.portsAtStation(eq(trip), eq(stationId), any())).thenReturn(List.of(port));
        when(membership.withSuggestionQuota(eq(driver), any())).thenAnswer(i -> i.getArgument(1, Supplier.class).get());
        when(map.route(A, B)).thenReturn(new Route(distance, 75, List.of(A, B)));
        when(map.matrix(eq(A), eq(destination), anyList())).thenReturn(new Matrix(List.of(
                new DirectionalLegs(new Leg(5, 10), destination == null ? null : new Leg(120, 80))), 2));
        var result = service.suggest(driver, request, Locale.ROOT);
        clearInvocations(map, membership);
        return new TripPlanRequest.StationRoute(result.suggestionId(), stationId);
    }

    @Test
    void nearbyUsesAuthenticatedOriginWithoutRankingQuotaOrSave() {
        var s = new Point(10, 106.01);
        var request = session(null, s, 0);
        when(map.route(A, s)).thenReturn(new Route(5, 10, List.of(A, s)));
        var result = new TripWorkflowController(service).stationRoute(() -> driver, request).getBody().data();
        assertEquals(Segment.ORIGIN_TO_STATION, result.segment());
        assertEquals(List.of(A, s), result.polyline());
        assertTrue(result.energyFeasible());
        verify(map).route(A, s);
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
        assertFalse(service.stationRoute(driver, request).energyFeasible());
        var plan = service.preview(driver, new TripPlanRequest(request.suggestionId(), TripPlanRequest.Source.suggested, List.of()));
        assertEquals(List.of(A, B), plan.polyline());
        verify(map, times(2)).route(B, s);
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
        var request = session(B, s, 120);
        assertThrows(CustomBusinessException.class, () -> service.stationRoute(driver, request));
        when(map.route(A, s)).thenReturn(new Route(5, 10, List.of(A, s)));
        when(map.route(s, B)).thenReturn(new Route(120, 80, List.of(s, B)));
        var plan = service.preview(driver, new TripPlanRequest(request.suggestionId(), TripPlanRequest.Source.suggested,
                List.of(new TripPlanRequest.Stop(stationId, port.connectorId()))));
        assertEquals(125, plan.distanceKm());
        assertThrows(CustomBusinessException.class, () -> service.preview(driver, new TripPlanRequest(
                request.suggestionId(), TripPlanRequest.Source.suggested, List.of(new TripPlanRequest.Stop(stationId, UUID.randomUUID())))));
        verify(map).route(A, s);
        verify(map).route(s, B);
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
        verify(map, times(30)).route(A, s);
    }
}
