package com.smart.evcharging.backend.service.impl;

import static com.smart.evcharging.backend.dto.response.StationSuggestionResponse.Mode.*;
import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.StationSuggestionProperties;
import com.smart.evcharging.backend.dto.response.StationSuggestionResponse;
import com.smart.evcharging.backend.dto.response.StationSuggestionResponse.*;
import com.smart.evcharging.backend.repository.StationSuggestionRepository;
import com.smart.evcharging.backend.service.StationSuggestionService;
import com.smart.evcharging.backend.service.MembershipService;
import com.smart.evcharging.backend.service.suggestion.*;
import com.smart.evcharging.backend.service.suggestion.FeasibilityChecker.Charging;
import com.smart.evcharging.backend.service.suggestion.FeasibilityChecker.PortCharge;
import com.smart.evcharging.backend.service.suggestion.FeasibilityChecker.Soc;
import com.smart.evcharging.backend.service.suggestion.StationRanker.*;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.MessageSource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Slf4j
@Service
@RequiredArgsConstructor
public class StationSuggestionServiceImpl implements StationSuggestionService {
    private final StationSuggestionRepository repository;
    private final VietMapClient map;
    private final StationSuggestionProperties settings;
    private final ObjectMapper json;
    private final MessageSource messages;
    private final MembershipService memberships;

    @Override
    public StationSuggestionResponse suggest(UUID tripId, String email, Integer requested, Locale locale) {
        Trip trip = repository.ownedTrip(tripId, email)
                .orElseThrow(() -> new CustomBusinessException(ErrorCodes.NOT_FOUND, HttpStatus.NOT_FOUND));
        return computeForDriver(email, trip, requested, locale).withTripId(tripId);
    }

    @Override
    public StationSuggestionResponse compute(Trip trip, Integer requested, Locale locale) {
        return compute(trip, requested, locale, null);
    }

    @Override
    public StationSuggestionResponse computeForDriver(String email, Trip trip, Integer requested, Locale locale) {
        return compute(trip, requested, locale, email);
    }

    private StationSuggestionResponse compute(Trip trip, Integer requested, Locale locale, String email) {
        long started = System.nanoTime();
        int topK = requested == null ? Math.min(settings.defaultTopK(), settings.maxTopK()) : requested;
        if (topK < 1 || topK > settings.maxTopK()) throw bad(ErrorCodes.SUGGESTION_TRIP_INVALID);
        if (trip.modelId() == null) throw bad(ErrorCodes.SUGGESTION_VEHICLE_INVALID);
        double searchRadius = trip.searchRadiusKm() == null ? settings.defaultSearchRadiusKm() : trip.searchRadiusKm();
        if (!trip.origin().valid() || trip.destination() != null && !trip.destination().valid()
                || !RangeCalculator.positive(searchRadius)) {
            throw bad(ErrorCodes.SUGGESTION_TRIP_INVALID);
        }
        Weights weights = weights(trip.weights());
        Energy energy;
        try {
            energy = RangeCalculator.calculate(trip, settings);
        } catch (IllegalArgumentException ex) {
            throw bad(ErrorCodes.SUGGESTION_VEHICLE_INVALID);
        }
        if (!repository.hasConnectorTypes(trip.modelId())) throw bad(ErrorCodes.SUGGESTION_COMPATIBILITY_UNKNOWN);
        if (email != null) {
            return memberships.withSuggestionQuota(email, () -> calculate(trip, energy, searchRadius, weights, topK, locale, started));
        }
        return calculate(trip, energy, searchRadius, weights, topK, locale, started);
    }

    private StationSuggestionResponse calculate(Trip trip, Energy energy, double searchRadius, Weights weights,
            int topK, Locale locale, long started) {
        if (trip.destination() == null) return nearby(trip, energy, searchRadius, weights, topK, locale);

        Route route = map.route(trip.origin(), trip.destination());
        double length = route.distanceKm();
        Mode mode = classify(energy, length);
        boolean single = mode == SINGLE_STOP_POSSIBLE;
        CorridorFilter geometry = single ? null : corridorGeometry(route);
        long minimum = (long) Math.ceil(Math.max(0, length - energy.initialRange()) / energy.postChargeRange());
        boolean direct = mode == NO_CHARGE_REQUIRED;
        TripSummary summary = new TripSummary(length, route.minutes(), energy.initialSoc(), energy.targetSoc(),
                energy.reserveSoc(), energy.battery(), energy.consumption(), energy.initialRange(), energy.postChargeRange(),
                minimum, direct ? energy.socAfter(energy.initialSoc(), length) : null,
                direct ? Math.max(0, energy.initialRange() - length) : null);
        boolean manual = mode == MULTI_STOP_REQUIRED || mode == INSUFFICIENT_INITIAL_RANGE;
        double radius = single ? Math.min(searchRadius, energy.initialRange()) : searchRadius;
        Bounds bounds = CorridorFilter.bounds(single ? List.of(trip.origin())
                : direct ? List.of(trip.destination()) : route.points(), radius);
        if (single) {
            log.debug("Station suggestion branch={} strategy=ORIGIN_RADIUS r0Km={} r1Km={} directKm={} searchRadiusKm={} effectiveRadiusKm={}",
                    mode, energy.initialRange(), energy.postChargeRange(), length, searchRadius, radius);
        }
        var grouped = compatiblePorts(trip, bounds);
        List<Candidate> candidates = single ? withinOriginRadius(grouped, trip, radius)
                : grouped.values().stream().map(ports -> candidate(ports, trip, geometry))
                        .filter(c -> (direct ? c.toDestination() : c.projection().distanceToRouteKm()) <= radius)
                        .sorted(Comparator.comparingDouble((Candidate c) -> c.projection().distanceAlongRouteKm())
                                .thenComparing(c -> c.port().stationId())).toList();
        if (single) log.debug("Single-stop candidates compatibleInBounds={} withinRadius={}", grouped.size(), candidates.size());
        Evaluation evaluation = manual ? new Evaluation() : evaluate(candidates, trip, energy, route, direct, weights);
        List<Ranked<Result>> ranked = StationRanker.rank(evaluation.options, weights, topK);
        if (single && ranked.isEmpty()) mode = NO_FEASIBLE_SINGLE_STOP;
        List<Station> stations = new ArrayList<>();
        for (var rank : ranked) stations.add(view(rank.option().value().candidate(), rank, stations.size() + 1, length));
        List<Station> corridor = manual ? candidates.stream().map(c -> view(c, null, null, length)).toList() : List.of();
        if (direct && stations.isEmpty()) {
            log.info("NO_CHARGE_REQUIRED empty radiusKm={} compatibleInBounds={} withinRadius={} evaluated={} "
                            + "energyRejected={} feasible={} missingTime={} missingCost={} rankable={}",
                    radius, grouped.size(), candidates.size(), evaluation.evaluated, evaluation.energyRejected,
                    evaluation.feasible, evaluation.missingTime, evaluation.missingCost, evaluation.rankable);
        }
        ReservePoint reserve = null;
        if (manual) {
            Projection point = geometry.reservePoint(energy.initialRange());
            reserve = new ReservePoint(point.point().latitude(), point.point().longitude(),
                    point.distanceAlongRouteKm(), point.segmentIndex());
        }
        if (single && log.isDebugEnabled()) {
            log.debug("Single-stop result mode={} energyRejected={} unreachable={} feasible={} rankable={} returned={}",
                    mode, evaluation.energyRejected, evaluation.unreachable, evaluation.feasible, evaluation.rankable, stations.size());
            for (Station station : stations) {
                log.debug("Single-stop option rank={} detourKm={} wsm={}", station.rank(), station.detourKm(), station.wsmScore());
            }
        }
        String source = direct ? "GEOGRAPHIC_DESTINATION_APPROXIMATION"
                : evaluation.elements > 0 ? "VIETMAP_MATRIX" : single ? "ORIGIN_RADIUS" : "VIETMAP_ROUTE_CORRIDOR";
        Metadata meta = new Metadata(grouped.size(), direct || single ? 0 : candidates.size(), candidates.size(),
                evaluation.evaluated, evaluation.feasible, evaluation.rankable, stations.size(), evaluation.truncated,
                evaluation.elements, evaluation.unreachable, evaluation.energyRejected, evaluation.missingTime,
                evaluation.missingCost, source, "CONSTANT_POWER_ESTIMATE", "UNKNOWN_EXCLUDED_FROM_TOTAL", Instant.now());
        String message = messages.getMessage("suggestion." + mode.name().toLowerCase(Locale.ROOT),
                new Object[]{summary.remainingRangeKm(), minimum}, locale);
        log.debug("Station suggestion mode={} compatible={} evaluated={} feasible={} matrixElements={} elapsedMs={}",
                mode, candidates.size(), evaluation.evaluated, evaluation.feasible, evaluation.elements,
                java.util.concurrent.TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
        return new StationSuggestionResponse(null, mode, message, manual, summary, route.points(), reserve,
                List.copyOf(stations), corridor, weights, meta);
    }

    private StationSuggestionResponse nearby(Trip trip, Energy energy, double radius, Weights weights, int topK, Locale locale) {
        boolean insufficient = energy.initialSoc() <= energy.reserveSoc();
        Mode mode = insufficient ? INSUFFICIENT_INITIAL_RANGE : NEARBY;
        Map<UUID, List<Port>> grouped = insufficient ? Map.of()
                : compatiblePorts(trip, CorridorFilter.bounds(List.of(trip.origin()), radius));
        var candidates = withinOriginRadius(grouped, trip, radius);
        var evaluation = evaluate(candidates, trip, energy, null, false, weights);
        var ranked = StationRanker.rank(evaluation.options, weights, topK);
        List<Station> stations = new ArrayList<>();
        for (var rank : ranked) stations.add(view(rank.option().value().candidate(), rank, stations.size() + 1, 0));
        TripSummary summary = new TripSummary(null, null, energy.initialSoc(), energy.targetSoc(), energy.reserveSoc(),
                energy.battery(), energy.consumption(), energy.initialRange(), energy.postChargeRange(), 0, null, null);
        Metadata meta = new Metadata(grouped.size(), 0, candidates.size(), evaluation.evaluated, evaluation.feasible,
                evaluation.rankable, stations.size(), evaluation.truncated, evaluation.elements, evaluation.unreachable,
                evaluation.energyRejected, evaluation.missingTime, evaluation.missingCost, "VIETMAP_MATRIX_ORIGIN",
                "CONSTANT_POWER_ESTIMATE", "UNKNOWN_EXCLUDED_FROM_TOTAL", Instant.now());
        return new StationSuggestionResponse(null, mode, messages.getMessage("suggestion." + mode.name().toLowerCase(Locale.ROOT),
                new Object[]{null, 0}, locale), false, summary, List.of(), null, List.copyOf(stations), List.of(), weights, meta);
    }

    private static CorridorFilter corridorGeometry(Route route) {
        try {
            return new CorridorFilter(route);
        } catch (IllegalArgumentException ex) {
            log.warn("VietMap api=route/v4 stage=corridor polyline={} reason={} exception=IllegalArgumentException",
                    route.points().size(), route.points().size() < 2 ? "short_polyline"
                            : route.points().stream().anyMatch(p -> !p.valid()) ? "coordinate_range" : "zero_length_geometry");
            throw new CustomBusinessException(ErrorCodes.SUGGESTION_MAP_INVALID, HttpStatus.BAD_GATEWAY);
        }
    }

    private Map<UUID, List<Port>> compatiblePorts(Trip trip, Bounds bounds) {
        Map<UUID, List<Port>> grouped = new LinkedHashMap<>();
        for (Port port : repository.ports(trip, bounds)) {
            if (port.point().valid()) grouped.computeIfAbsent(port.stationId(), ignored -> new ArrayList<>()).add(port);
        }
        return grouped;
    }

    private static List<Candidate> withinOriginRadius(Map<UUID, List<Port>> grouped, Trip trip, double radius) {
        return grouped.values().stream().map(ports -> {
            Point point = ports.getFirst().point();
            return new Candidate(ports, null, CorridorFilter.distance(trip.origin(), point),
                    trip.destination() == null ? 0 : CorridorFilter.distance(point, trip.destination()));
        }).filter(c -> c.fromOrigin() <= radius)
                .sorted(Comparator.comparingDouble(Candidate::fromOrigin).thenComparing(c -> c.port().stationId()))
                .toList();
    }

    public static Mode classify(Energy energy, double distance) {
        if (energy.initialRange() == 0 && energy.initialSoc() <= energy.reserveSoc()) return INSUFFICIENT_INITIAL_RANGE;
        if (distance <= energy.initialRange()) return NO_CHARGE_REQUIRED;
        return distance <= energy.initialRange() + energy.postChargeRange()
                ? SINGLE_STOP_POSSIBLE : MULTI_STOP_REQUIRED;
    }

    private Evaluation evaluate(List<Candidate> candidates, Trip trip, Energy e, Route route, boolean direct, Weights w) {
        Evaluation result = new Evaluation();
        boolean nearby = trip.destination() == null;
        double tolerance = settings.distanceToleranceKm();
        var eligible = candidates.stream().filter(c -> direct
                ? route.distanceKm() + c.toDestination() <= e.initialRange() + tolerance
                : c.fromOrigin() <= e.initialRange() + tolerance && c.toDestination() <= e.postChargeRange() + tolerance)
                .toList();
        result.energyRejected = candidates.size() - eligible.size();
        List<Candidate> selected = direct ? eligible : nearby
                ? eligible.stream().limit(settings.maxMatrixCandidates()).toList()
                : preselect(eligible, trip, settings.maxMatrixCandidates());
        result.truncated = selected.size() < eligible.size();
        result.evaluated = selected.size();
        if (!nearby && !direct) {
            log.debug("Single-stop pre-Matrix energyEligible={} matrixCandidates={} truncated={}",
                    eligible.size(), selected.size(), result.truncated);
        }
        Matrix matrix = direct || selected.isEmpty() ? new Matrix(List.of(), 0)
                : map.matrix(trip.origin(), trip.destination(), selected.stream().map(c -> c.port().point()).toList());
        result.elements = matrix.requestedElements();
        for (int i = 0; i < selected.size(); i++) {
            Candidate c = selected.get(i);
            DirectionalLegs legs = direct ? null : matrix.legs().get(i);
            if (!direct && (legs.inbound() == null || !nearby && legs.outbound() == null)) {
                result.unreachable++;
                continue;
            }
            double inbound = direct ? route.distanceKm() + c.toDestination() : legs.inbound().distanceKm();
            Double outbound = direct || nearby ? null : legs.outbound().distanceKm();
            Soc soc = FeasibilityChecker.evaluate(e, inbound, outbound, tolerance);
            if (soc == null) {
                result.energyRejected++;
                continue;
            }
            result.feasible++;
            Double driving = direct ? null : legs.inbound().minutes() + (nearby ? 0 : legs.outbound().minutes());
            boolean rankable = false;
            List<PortCharge> options = new ArrayList<>();
            for (Port port : c.ports()) {
                Charging charge = FeasibilityChecker.charge(trip, e, port, soc);
                if (charge.minutes() == null) result.missingTime++;
                if (charge.cost() == null) result.missingCost++;
                options.add(new PortCharge(port, charge));
            }
            // Single-stop WSM compares stations, each represented by one reference port.
            if (!nearby && !direct) {
                options = options.stream().filter(option -> option.charge().effectivePower() != null)
                        .min(PortCharge.PLANNING_ORDER).stream().toList();
            }
            for (PortCharge choice : options) {
                Port port = choice.port();
                Charging charge = choice.charge();
                Double totalTime = charge.minutes();
                if (!direct && totalTime != null) totalTime += driving;
                Criteria raw = new Criteria(direct ? c.toDestination() : inbound + (nearby ? 0 : outbound), totalTime,
                        charge.cost() == null ? null : charge.cost().doubleValue());
                var item = new Result(c, port, soc, charge, inbound, outbound, driving, totalTime, direct);
                var option = new Option<>(port.stationId(), port.connectorId(), raw, item);
                if (StationRanker.eligible(option, w)) {
                    result.options.add(option);
                    rankable = true;
                }
            }
            if (rankable) result.rankable++;
        }
        return result;
    }

    private static List<Candidate> preselect(List<Candidate> candidates, Trip trip, int limit) {
        if (candidates.size() <= limit) return candidates;
        // Reserve one place per occupied section of the radial charging region before filling by quality.
        double start = candidates.getFirst().fromOrigin();
        double width = (candidates.getLast().fromOrigin() - start) / limit;
        Comparator<Candidate> order = Comparator.<Candidate>comparingDouble(c -> c.fromOrigin() + c.toDestination())
                .thenComparing(c -> c.port().price() == null)
                .thenComparing(Comparator.comparingDouble((Candidate c) -> bestPower(c, trip)).reversed())
                .thenComparing(c -> c.port().stationId());
        var sorted = candidates.stream().sorted(order).toList();
        var bins = new TreeMap<Integer, Candidate>();
        for (Candidate c : sorted) {
            int bin = width > 0 ? Math.min(limit - 1, (int) ((c.fromOrigin() - start) / width)) : 0;
            bins.putIfAbsent(bin, c);
        }
        var selected = new LinkedHashSet<>(bins.values());
        for (Candidate c : sorted) {
            if (selected.size() == limit) break;
            selected.add(c);
        }
        return List.copyOf(selected);
    }

    private static double bestPower(Candidate candidate, Trip trip) {
        return candidate.ports().stream().mapToDouble(port -> {
            Double power = "AC".equals(port.currentType()) ? trip.acPower() : trip.dcPower();
            return port.power() == null || power == null ? 0 : Math.min(port.power(), power);
        }).max().orElse(0);
    }

    private Weights weights(String raw) {
        try {
            JsonNode node = json.readTree(raw);
            if (node == null || !node.isObject() || !node.path("d").isNumber()
                    || !node.path("t").isNumber() || !node.path("c").isNumber()) throw new IllegalArgumentException();
            return Weights.normalized(node.path("d").asDouble(), node.path("t").asDouble(), node.path("c").asDouble());
        } catch (JacksonException | IllegalArgumentException ex) {
            throw bad(ErrorCodes.SUGGESTION_TRIP_INVALID);
        }
    }

    private static Candidate candidate(List<Port> ports, Trip trip, CorridorFilter geometry) {
        Point point = ports.getFirst().point();
        return new Candidate(ports, geometry.project(point), CorridorFilter.distance(trip.origin(), point),
                CorridorFilter.distance(point, trip.destination()));
    }

    private static Station view(Candidate c, Ranked<Result> ranking, Integer rank, double length) {
        Port port = c.port();
        Result r = ranking == null ? null : ranking.option().value();
        boolean road = r != null && !r.approximate();
        Double totalKm = road ? r.inbound() + (r.outbound() == null ? 0 : r.outbound()) : null;
        int available = (int) c.ports().stream().filter(p -> "available".equals(p.connectorStatus())).count();
        return new Station(port.stationId(), port.stationName(), port.point().latitude(), port.point().longitude(),
                port.address(), port.operatorId(), port.operatorName(), port.stationStatus(), port.price(),
                c.projection() == null ? null : c.projection().distanceAlongRouteKm(),
                c.projection() == null ? null : c.projection().distanceToRouteKm(),
                c.projection() == null ? null : c.projection().point(),
                c.ports().stream().map(StationSuggestionServiceImpl::connector).toList(), c.ports().size(), available,
                r == null ? null : connector(r.port()), r == null ? null : r.charge().vehiclePower(),
                r == null ? null : r.charge().effectivePower(), r == null ? null : r.inbound(),
                road ? r.outbound() : null, c.fromOrigin(), c.projection() == null && (r == null || r.outbound() == null) ? null : c.toDestination(),
                totalKm, totalKm == null || r.outbound() == null ? null : totalKm - length,
                road ? r.driving() : null, r == null ? null : r.charge().minutes(), null,
                road ? r.totalTime() : null, r == null ? null : r.charge().energy(),
                r == null ? null : r.soc().arrival(), r == null ? null : r.soc().departure(),
                road ? r.soc().destination() : null,
                r == null || r.charge().cost() == null ? null : r.charge().cost().setScale(2, RoundingMode.HALF_UP),
                rank, ranking == null ? null : ranking.score(), ranking == null ? null : ranking.option().raw(),
                ranking == null ? null : ranking.normalized(), r == null ? "SEQUENCE_REQUIRED" : road ? "ENERGY_FEASIBLE" : "APPROXIMATE",
                r == null ? "CORRIDOR_PROJECTION" : road ? "ROAD_DISTANCE_ESTIMATE" : "GEOGRAPHIC_LOWER_BOUND", port.operatorLogoUrl());
    }

    private static Connector connector(Port p) {
        return new Connector(p.connectorId(), p.typeId(), p.code(), p.typeName(), p.currentType(), p.connectorStatus(), p.power());
    }

    private static CustomBusinessException bad(String code) {
        return new CustomBusinessException(code, HttpStatus.BAD_REQUEST);
    }

    private record Candidate(List<Port> ports, Projection projection, double fromOrigin, double toDestination) {
        Port port() { return ports.getFirst(); }
    }

    private record Result(Candidate candidate, Port port, Soc soc, Charging charge, double inbound,
            Double outbound, Double driving, Double totalTime, boolean approximate) {}

    private static final class Evaluation {
        final List<Option<Result>> options = new ArrayList<>();
        int evaluated, feasible, rankable, elements, unreachable, energyRejected, missingTime, missingCost;
        boolean truncated;
    }
}
