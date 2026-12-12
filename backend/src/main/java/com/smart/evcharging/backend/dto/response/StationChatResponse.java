package com.smart.evcharging.backend.dto.response;

import com.smart.evcharging.backend.dto.request.StationChatRequest.Criteria;
import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

public record StationChatResponse(String message, List<StationCard> stations, Criteria context) {
    public record StationCard(UUID id, String name, String address, String status,
            Boolean alwaysOpen, LocalTime openingTime, LocalTime closingTime,
            BigDecimal pricePerKwh, BigDecimal maxPowerKw, List<String> connectorCodes) {}
}
