package com.smart.evcharging.backend.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record VehicleInfoResponse(UUID id, UUID brandId, String model, BigDecimal batteryKwh, int rangeNedcKm, Instant createdAt, Instant updatedAt, UUID createdByUserId,
        BigDecimal consumptionKwhPerKm, BigDecimal acMaxPowerKw, BigDecimal dcMaxPowerKw,
        List<VehicleConnectorTypeResponse> connectorTypes) {}
