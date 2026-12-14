package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.StationSuggestionProperties;
import com.smart.evcharging.backend.dto.request.StationSuggestionRequest;
import com.smart.evcharging.backend.dto.request.TripPlanRequest;
import com.smart.evcharging.backend.dto.request.TripPlanRequest.Source;
import com.smart.evcharging.backend.dto.response.StationSuggestionResponse;
import com.smart.evcharging.backend.dto.response.TripWorkflowResponse.*;
import com.smart.evcharging.backend.repository.SavedTripRepository;
import com.smart.evcharging.backend.repository.StationSuggestionRepository;
import com.smart.evcharging.backend.service.StationSuggestionService;
import com.smart.evcharging.backend.service.TripWorkflowService;
import com.smart.evcharging.backend.service.suggestion.*;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.*;
import java.math.BigDecimal;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

@lombok.extern.slf4j.Slf4j
@Service
@RequiredArgsConstructor
public class TripWorkflowServiceImpl implements TripWorkflowService {
    private static final Set<Double> SEARCH_RADII_KM = Set.of(5.0, 10.0, 15.0, 20.0);
    private final StationSuggestionRepository stations;
    private final SavedTripRepository savedTrips;
    private final StationSuggestionService suggestion;
    private final StationSuggestionProperties settings;
    private final VietMapClient map;
    private final ObjectMapper json;
    private final RouteLegCache legs = new RouteLegCache();
    private final java.util.concurrent.ScheduledExecutorService cleanup =
            java.util.concurrent.Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().daemon().factory());

    @jakarta.annotation.PostConstruct
    void startCleanup() {
        cleanup.scheduleWithFixedDelay(legs::purge, 1, 1, java.util.concurrent.TimeUnit.MINUTES);
    }

    @jakarta.annotation.PreDestroy
    void stopCleanup() { cleanup.shutdownNow(); }

    private Route route(UUID session, Point from, Point to) {
        var key = new RouteLegCache.Key(session, from, to, VietMapClient.ROUTING_PROFILE);
        return legs.get(key, map.routeTimeout(), () -> map.route(from, to));
    }

    private final TripPreviewCache<Computation> computations = new TripPreviewCache<>();
    private final TripPreviewCache<SaveCandidate> previews = new TripPreviewCache<>();

    @Override
    public Suggestion suggest(String email, StationSuggestionRequest request, Locale locale) {
        if (request.searchRadiusKm() != null && !SEARCH_RADII_KM.contains(request.searchRadiusKm())) {
            throw new CustomBusinessException(ErrorCodes.INVALID_SEARCH_RADIUS, HttpStatus.BAD_REQUEST);
        }
        var weights = request.weights() == null ? new StationSuggestionRequest.Weights(.4, .3, .3) : request.weights();
        Trip input = stations.fromOwnedVehicle(email, request, json.writeValueAsString(weights))
                .orElseThrow(() -> new CustomBusinessException(ErrorCodes.NOT_FOUND, HttpStatus.NOT_FOUND));
        var result = suggestion.computeForDriver(email, input, request.topK(), locale);
        UUID id = UUID.randomUUID();
        if (input.destination() != null && result.tripSummary().directDistanceKm() != null
                && result.tripSummary().directDriveTimeMin() != null && result.polyline().size() >= 2) {
            legs.seed(new RouteLegCache.Key(id, input.origin(), input.destination(), VietMapClient.ROUTING_PROFILE),
                    new Route(result.tripSummary().directDistanceKm(), result.tripSummary().directDriveTimeMin(), result.polyline()));
        }
        computations.put(id, email, new Computation(request, input, result));
        return new Suggestion(id, result);
    }

    // Bound provider calls per driver, independently of membership suggestion quota.
    private final Map<String, Deque<Long>> previewCalls = new HashMap<>();
    private static final int PREVIEWS_PER_MINUTE = 30;

    private final Map<String, Deque<Long>> manualCalls = new HashMap<>();

    private synchronized void reserve(String email, Map<String, Deque<Long>> callsByDriver) {
        long now = System.currentTimeMillis();
        long cutoff = now - 60_000;
        callsByDriver.values().removeIf(times -> times.getLast() <= cutoff);
        var calls = callsByDriver.computeIfAbsent(email.toLowerCase(Locale.ROOT), ignored -> new ArrayDeque<>());
        while (!calls.isEmpty() && calls.getFirst() <= cutoff) calls.removeFirst();
        if (calls.size() >= PREVIEWS_PER_MINUTE)
            throw new CustomBusinessException("error.too-many-attempts", HttpStatus.TOO_MANY_REQUESTS);
        calls.addLast(now);
    }

    @Override
    public StationRoutePreview stationRoute(String email, TripPlanRequest.StationRoute request) {
        long start = System.nanoTime();
        try {
            return checkStationRoutePreview(email, request);
        } finally {
            log.debug("stationRoute elapsedMs={}", (System.nanoTime() - start) / 1_000_000);
        }
    }

    private StationRoutePreview checkStationRoutePreview(String email, TripPlanRequest.StationRoute request) {
        var computation = computations.owned(request.suggestionId(), email);
        var result = computation.result();
        boolean direct = result.mode() == StationSuggestionResponse.Mode.NO_CHARGE_REQUIRED;
        if (!direct && result.mode() != StationSuggestionResponse.Mode.NEARBY) throw invalid();
        var station = result.stations().stream().filter(s -> s.stationId().equals(request.stationId()))
                .findFirst().orElseThrow(TripWorkflowServiceImpl::invalid);
        Trip input = computation.input();
        reserve(email, previewCalls);
        var point = new Point(station.latitude(), station.longitude());
        if (!point.valid() || stations.portsAtStation(input, station.stationId(), null).stream()
                .noneMatch(port -> point.equals(port.point()))) throw invalid();

        Energy energy = RangeCalculator.calculate(input, settings);
        var summary = result.tripSummary();
        double startSoc = direct ? summary.socAtDestination() : energy.initialSoc();
        Route leg = route(request.suggestionId(), direct ? input.destination() : input.origin(), point);
        double arrival = energy.socAfter(startSoc, leg.distanceKm());
        return new StationRoutePreview(request.suggestionId(), station.stationId(), result.mode(),
                direct ? Segment.DESTINATION_TO_STATION : Segment.ORIGIN_TO_STATION,
                leg.points(), leg.distanceKm(), leg.minutes(), withinReserve(energy, startSoc, leg.distanceKm()),
                arrival < 0 ? null : arrival, leg.distanceKm() + (direct ? summary.directDistanceKm() : 0),
                leg.minutes() + (direct ? summary.directDriveTimeMin() : 0));
    }

    @Override
    public Preview preview(String email, TripPlanRequest request) {
        long start = System.nanoTime();
        try {
            return checkPreview(email, request);
        } finally {
            log.debug("preview elapsedMs={}", (System.nanoTime() - start) / 1_000_000);
        }
    }

    private Preview checkPreview(String email, TripPlanRequest request) {
        Computation computation = computations.owned(request.suggestionId(), email);
        validatePreview(computation.result(), request);
        if (request.source() == Source.manual) reserve(email, manualCalls);
        if (request.source() == Source.suggested && !request.stops().isEmpty()) reserve(email, previewCalls);
        return calculatePlan(email, request, computation, false).preview();
    }

    @Override
    public Progress progress(String email, TripPlanRequest.Progress request) {
        long start = System.nanoTime();
        try {
            return checkProgress(email, request);
        } finally {
            log.debug("progress elapsedMs={}", (System.nanoTime() - start) / 1_000_000);
        }
    }

    private Progress checkProgress(String email, TripPlanRequest.Progress request) {
        Computation computation = computations.owned(request.suggestionId(), email);
        if (request.source() != Source.manual
                || computation.result().mode() != StationSuggestionResponse.Mode.MULTI_STOP_REQUIRED
                || request.stops().stream().map(TripPlanRequest.ProgressStop::stationId).distinct().count() != request.stops().size()) {
            throw invalid();
        }
        reserve(email, manualCalls);
        var stops = request.stops().stream()
                .map(stop -> new TripPlanRequest.Stop(stop.stationId(), stop.connectorId())).toList();
        try {
            return calculatePlan(email, new TripPlanRequest(request.suggestionId(), request.source(), stops), computation, true);
        } catch (VietMapClient.ProviderQuotaExceeded ex) {
            throw new CustomBusinessException(ErrorCodes.TRIP_MAP_QUOTA, HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    private Progress calculatePlan(String email, TripPlanRequest request, Computation computation, boolean allowPartial) {
        Trip input = computation.input();
        Energy energy = RangeCalculator.calculate(input, settings);
        Point previous = input.origin();
        double soc = energy.initialSoc();
        double distance = 0, driving = 0, charging = 0, charged = 0;
        BigDecimal cost = BigDecimal.ZERO;
        List<Stop> stops = new ArrayList<>();
        List<Point> geometry = new ArrayList<>();
        for (var selected : request.stops()) {
            List<Port> ports = stations.portsAtStation(input, selected.stationId(), selected.connectorId());
            if (ports.isEmpty()) throw invalid();
            Port station = ports.getFirst();
            Route leg = route(request.suggestionId(), previous, station.point());
            if (allowPartial && !withinReserve(energy, soc, leg.distanceKm())) {
                return partial(energy, soc, leg, geometry, stops, station.stationName());
            }
            double arrival = checkedArrival(energy, soc, leg.distanceKm());
            double departure = Math.max(arrival, energy.targetSoc());
            var stationSoc = new FeasibilityChecker.Soc(arrival, departure, null);
            var selectedPort = ports.stream()
                    .map(port -> new PortCharge(port, FeasibilityChecker.charge(input, energy, port, stationSoc)))
                    .filter(option -> option.charge().effectivePower() != null && option.charge().cost() != null)
                    .min(Comparator.<PortCharge, Boolean>comparing(option -> !"available".equals(option.port().connectorStatus()))
                            .thenComparing(option -> option.charge().effectivePower(), Comparator.reverseOrder())
                            .thenComparing(option -> option.port().connectorId()))
                    .orElseThrow(TripWorkflowServiceImpl::invalid);
            var port = selectedPort.port();
            var charge = selectedPort.charge();
            stops.add(new Stop(port.stationId(), port.connectorId(), port.stationName(), leg.distanceKm(), leg.minutes(),
                    arrival, departure, charge.energy(), charge.effectivePower(), charge.minutes(), port.price(), charge.cost()));
            distance += leg.distanceKm();
            driving += leg.minutes();
            charging += charge.minutes();
            charged += charge.energy();
            cost = cost.add(charge.cost());
            geometry.addAll(leg.points());
            previous = port.point();
            soc = departure;
        }
        var summary = computation.result().tripSummary();
        Route last = request.stops().isEmpty() && request.source() == Source.suggested
                ? new Route(summary.directDistanceKm(), summary.directDriveTimeMin(), computation.result().polyline())
                : route(request.suggestionId(), previous, input.destination());
        double remainingRange = remainingRange(energy, soc);
        if (allowPartial && !withinReserve(energy, soc, last.distanceKm())) {
            return partial(energy, soc, last, geometry, stops, null);
        }
        double destinationSoc = checkedArrival(energy, soc, last.distanceKm());
        distance += last.distanceKm();
        driving += last.minutes();
        geometry.addAll(last.points());
        UUID id = UUID.randomUUID();
        var preview = new Preview(id, request.source(), List.copyOf(geometry), distance, driving, charging,
                driving + charging, charged, cost, destinationSoc, List.copyOf(stops));
        previews.put(id, email, new SaveCandidate(computation, preview));
        return new Progress(preview.polyline(), List.of(), remainingRange, null, preview.stops(), preview,
                new LastLeg(last.distanceKm(), last.minutes(), 0, destinationSoc, energy.reserveSoc(), distance));
    }

    private record PortCharge(Port port, FeasibilityChecker.Charging charge) {}

    private static Progress partial(Energy energy, double soc, Route leg, List<Point> geometry,
            List<Stop> stops, String blockedStation) {
        double range = remainingRange(energy, soc);
        Projection split = new CorridorFilter(leg).reservePoint(range);
        var reachable = new ArrayList<>(geometry);
        reachable.addAll(leg.points().subList(0, split.segmentIndex() + 1));
        reachable.add(split.point());
        var beyond = new ArrayList<Point>();
        beyond.add(split.point());
        beyond.addAll(leg.points().subList(split.segmentIndex() + 1, leg.points().size()));
        double arrival = energy.socAfter(soc, leg.distanceKm());
        var last = new LastLeg(leg.distanceKm(), leg.minutes(), Math.max(0, leg.distanceKm() - range),
                arrival < 0 ? null : arrival, energy.reserveSoc(),
                stops.stream().mapToDouble(Stop::distanceKm).sum() + leg.distanceKm());
        return new Progress(List.copyOf(reachable), List.copyOf(beyond), range, blockedStation, List.copyOf(stops), null, last);
    }

    private static double remainingRange(Energy energy, double soc) {
        return Math.max(0, (soc - energy.reserveSoc()) * energy.battery() / energy.consumption());
    }

    @Override
    public Saved save(String email, UUID planId) {
        SaveCandidate candidate = previews.owned(planId, email);
        if (candidate.preview.source() != Source.manual
                || candidate.computation.result().mode() != StationSuggestionResponse.Mode.MULTI_STOP_REQUIRED) {
            throw invalid();
        }
        synchronized (candidate) {
            if (candidate.saved == null) {
                var computation = candidate.computation;
                candidate.saved = savedTrips.save(email, computation.request(), computation.input(), candidate.preview,
                        null, null, computation.result().effectiveWeights(),
                        computation.result().tripSummary().targetSoc(), computation.result().tripSummary().reserveSoc(),
                        computation.input().searchRadiusKm() == null ? settings.defaultSearchRadiusKm() : computation.input().searchRadiusKm());
            }
            return candidate.saved;
        }
    }

    private double checkedArrival(Energy energy, double start, double distance) {
        if (!withinReserve(energy, start, distance)) throw invalid();
        return Math.max(0, energy.socAfter(start, distance));
    }

    private boolean withinReserve(Energy energy, double start, double distance) {
        double tolerance = settings.distanceToleranceKm() * energy.consumption() / energy.battery();
        return energy.socAfter(start, distance) + tolerance >= energy.reserveSoc();
    }

    private static void validatePreview(StationSuggestionResponse result, TripPlanRequest request) {
        if (request.source() == Source.manual) {
            if (result.mode() != StationSuggestionResponse.Mode.MULTI_STOP_REQUIRED || request.stops().size() < 2) {
                throw invalid();
            }
            return;
        }
        if (request.stops().isEmpty() && result.mode() == StationSuggestionResponse.Mode.NO_CHARGE_REQUIRED) return;
        if (request.stops().size() != 1 || result.mode() != StationSuggestionResponse.Mode.SINGLE_STOP_POSSIBLE) {
            throw invalid();
        }
        var stop = request.stops().getFirst();
        boolean compatible = result.stations().stream().anyMatch(station -> station.stationId().equals(stop.stationId())
                && station.compatibleConnectors().stream().anyMatch(c -> c.id().equals(stop.connectorId())));
        if (!compatible) throw invalid();
    }

    private static CustomBusinessException invalid() {
        return new CustomBusinessException(ErrorCodes.TRIP_PLAN_INVALID, HttpStatus.UNPROCESSABLE_ENTITY);
    }

    private record Computation(StationSuggestionRequest request, Trip input, StationSuggestionResponse result) {}

    private static final class SaveCandidate {
        final Computation computation;
        final Preview preview;
        Saved saved;

        SaveCandidate(Computation computation, Preview preview) {
            this.computation = computation;
            this.preview = preview;
        }
    }
}
