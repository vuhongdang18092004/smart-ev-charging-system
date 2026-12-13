package com.smart.evcharging.backend.dto.response;

import com.smart.evcharging.backend.dto.request.TripPlanRequest.Source;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public final class TripWorkflowResponse {
    private TripWorkflowResponse() {}

    public record Suggestion(UUID suggestionId, StationSuggestionResponse result) {}
    public enum Segment { ORIGIN_TO_STATION, DESTINATION_TO_STATION }
    public record StationRoutePreview(UUID suggestionId, UUID stationId, StationSuggestionResponse.Mode mode,
            Segment segment, List<Point> polyline, double distanceKm, double driveTimeMin,
            boolean energyFeasible, Double socOnArrival, double totalDistanceKm, double totalDriveTimeMin) {}
    public record Progress(List<Point> reachable, List<Point> beyondReserve, double remainingRangeKm,
            String blockedStation, List<Stop> stops, Preview preview, LastLeg lastLeg) {}
    // Last attempted road segment, ending at B or at the first blocked station.
    public record LastLeg(double distanceKm, double drivingMinutes, double excessKm,
            Double arrivalSoc, double reserveSoc, double totalDistanceKm) {}
    public record Preview(UUID planId, Source source, List<Point> polyline, double distanceKm, double drivingMinutes,
            double chargingMinutes, double estimatedMinutes, double energyKwh, BigDecimal costVnd,
            double destinationSoc, List<Stop> stops) {}
    public record Stop(UUID stationId, UUID connectorId, String stationName, double distanceKm, double drivingMinutes,
            double arrivalSoc, double departureSoc, double energyKwh, double powerKw,
            double chargingMinutes, BigDecimal pricePerKwh, BigDecimal costVnd) {}
    public record Saved(UUID tripId, UUID routePlanId) {}
}
