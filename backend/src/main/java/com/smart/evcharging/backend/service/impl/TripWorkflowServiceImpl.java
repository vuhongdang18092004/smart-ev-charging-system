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
        if (input.destination() != null) computations.put(id, email, new Computation(request, input, result));
        return new Suggestion(id, result);
    }

    @Override
    public Preview preview(String email, TripPlanRequest request) {
        Computation computation = computations.owned(request.suggestionId(), email);
        validatePreview(computation.result(), request);
        return calculatePlan(email, request, computation, false).preview();
    }

    @Override
    public Progress progress(String email, TripPlanRequest.Progress request) {
        Computation computation = computations.owned(request.suggestionId(), email);
        if (request.source() != Source.manual
                || computation.result().mode() != StationSuggestionResponse.Mode.MULTI_STOP_REQUIRED
                || request.stops().stream().map(TripPlanRequest.ProgressStop::stationId).distinct().count() != request.stops().size()) {
            throw invalid();
        }
        var stops = request.stops().stream()
                .map(stop -> new TripPlanRequest.Stop(stop.stationId(), stop.connectorId())).toList();
        return calculatePlan(email, new TripPlanRequest(request.suggestionId(), request.source(), stops), computation, true);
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
            Route leg = map.route(previous, station.point());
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
        Route last = map.route(previous, input.destination());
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
        return new Progress(preview.polyline(), List.of(), remainingRange, null, preview.stops(), preview);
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
        return new Progress(List.copyOf(reachable), List.copyOf(beyond), range, blockedStation, List.copyOf(stops), null);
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
        boolean recommended = result.stations().stream().anyMatch(station -> station.stationId().equals(stop.stationId())
                && station.recommendedConnector() != null && station.recommendedConnector().id().equals(stop.connectorId()));
        if (!recommended) throw invalid();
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
