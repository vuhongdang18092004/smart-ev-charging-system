package com.smart.evcharging.backend.dto.response;

import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record SavedTripDetail(UUID id, OffsetDateTime createdAt, Location origin, Location destination,
        Plan plan) {
    public record Location(String address, Double latitude, Double longitude) {}
    public record Plan(UUID id, OffsetDateTime savedAt, Double distanceKm, Double drivingMinutes,
            Double chargingMinutes, Double totalMinutes, Double energyKwh, BigDecimal costVnd,
            List<Point> geometry, List<Stop> stops) {}
    public record Stop(int sequence, UUID stationId, String stationName, String address,
            Double latitude, Double longitude, UUID connectorId, String connectorCode, String connectorName,
            String currentType, Double powerKw, Double chargingMinutes, Double arrivalSoc, Double departureSoc,
            Double energyKwh, BigDecimal pricePerKwh, BigDecimal costVnd, Double distanceFromPrevKm,
            Double driveTimeFromPrevMin) {}
}
