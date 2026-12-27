package com.smart.evcharging.backend.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.smart.evcharging.backend.service.suggestion.StationRanker.Weights;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Criteria;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record StationSuggestionResponse(@JsonInclude(JsonInclude.Include.NON_NULL) UUID tripId,
        Mode mode, String message, boolean manualPlanningRequired,
        TripSummary tripSummary, List<Point> polyline, ReservePoint batteryReservePoint,
        List<Station> stations, List<Station> corridorStations, Weights effectiveWeights, Metadata metadata) {
    public enum Mode { NO_CHARGE_REQUIRED, SINGLE_STOP_POSSIBLE, MULTI_STOP_REQUIRED,
        NO_FEASIBLE_SINGLE_STOP, INSUFFICIENT_INITIAL_RANGE, NEARBY }

    public StationSuggestionResponse withTripId(UUID id) {
        return new StationSuggestionResponse(id, mode, message, manualPlanningRequired, tripSummary, polyline,
                batteryReservePoint, stations, corridorStations, effectiveWeights, metadata);
    }

    public record TripSummary(Double directDistanceKm, Double directDriveTimeMin, double initialSoc,
            double targetSoc, double reserveSoc, double batteryCapacityKwh, double adjustedConsumptionKwhPerKm,
            double initialRangeKm, double postChargeRangeKm, long minimumChargingStops,
            Double socAtDestination, Double remainingRangeKm) {}

    public record ReservePoint(double latitude, double longitude, double distanceAlongRouteKm, int segmentIndex) {}

    public record Connector(UUID id, UUID connectorTypeId, String code, String name, String currentType,
            String status, Double connectorPowerKw) {}

    public record Station(UUID stationId, String stationName, double latitude, double longitude, String address,
            UUID operatorId, String operatorName, String operationalStatus, BigDecimal pricePerKwh,
            Double distanceAlongRouteKm, Double distanceToRouteKm, Point projectedRouteCoordinate,
            List<Connector> compatibleConnectors, int compatibleConnectorCount, int availableCompatibleConnectorCount,
            Connector recommendedConnector, Double vehicleMaxChargingPowerKw, Double effectiveChargingPowerKw,
            Double distanceFromOriginKm, Double distanceToDestinationKm, Double geographicDistanceFromOriginKm, Double geographicDistanceFromDestinationKm,
            Double totalDistanceKm, Double detourKm, Double driveTimeMin, Double chargeTimeMin, Double estimatedWaitTimeMin,
            Double totalEstimatedTimeMin, Double energyNeededKwh, Double socOnArrival, Double socOnDeparture,
            Double socAtDestination, BigDecimal estimatedCostVnd, Integer rank, Double wsmScore,
            Criteria rawCriteria, Criteria normalizedCriteria, String feasibilityStatus, String estimationQuality, String operatorLogoUrl) {}

    public record Metadata(int boundingBoxCompatibleCandidates, int totalCorridorCandidates, int compatibleCandidates,
            int evaluatedCandidates, int feasibleCandidates, int rankableCandidates, int returnedCandidates, boolean candidateSearchTruncated,
            int matrixElementsRequested, int unreachableCandidates, int energyRejectedCandidates,
            int unknownChargingTimeOptions, int unknownCostOptions, String distanceSource,
            String chargingTimeModel, String waitingTimeModel, Instant computedAt) {}
}
