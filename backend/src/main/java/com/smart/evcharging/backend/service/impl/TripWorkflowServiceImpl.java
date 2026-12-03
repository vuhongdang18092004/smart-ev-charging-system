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
        Trip input = computation.input();
        Energy energy = RangeCalculator.calculate(input, settings);
        Point previous = input.origin();
        double soc = energy.initialSoc();
        double distance = 0, driving = 0, charging = 0, charged = 0;
        BigDecimal cost = BigDecimal.ZERO;
        List<Stop> stops = new ArrayList<>();
        List<Point> geometry = new ArrayList<>();
        for (var selected : request.stops()) {
            Port port = stations.ports(input, new Bounds(-90, 90, -180, 180), selected.connectorId()).stream()
                    .filter(p -> p.stationId().equals(selected.stationId())).findFirst().orElseThrow(TripWorkflowServiceImpl::invalid);
            Route leg = map.route(previous, port.point());
            double arrival = checkedArrival(energy, soc, leg.distanceKm());
            double departure = Math.max(arrival, energy.targetSoc());
            var charge = FeasibilityChecker.charge(input, energy, port, new FeasibilityChecker.Soc(arrival, departure, null));
            if (charge.effectivePower() == null || charge.cost() == null) throw invalid();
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
        double destinationSoc = checkedArrival(energy, soc, last.distanceKm());
        distance += last.distanceKm();
        driving += last.minutes();
        geometry.addAll(last.points());
        UUID id = UUID.randomUUID();
        var preview = new Preview(id, request.source(), List.copyOf(geometry), distance, driving, charging,
                driving + charging, charged, cost, destinationSoc, List.copyOf(stops));
        previews.put(id, email, new SaveCandidate(computation, preview));
        return preview;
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
        double arrival = energy.socAfter(start, distance);
        double tolerance = settings.distanceToleranceKm() * energy.consumption() / energy.battery();
        if (arrival + tolerance < energy.reserveSoc()) throw invalid();
        return Math.max(0, arrival);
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
