package com.smart.evcharging.backend.dto.response;

import java.util.List;
import java.util.UUID;
import java.math.BigDecimal;

public record VehicleOptionResponse(UUID id, UUID brandId, String model, String brandName,
        BigDecimal batteryKwh, BigDecimal consumptionKwhPerKm, BigDecimal acMaxPowerKw, BigDecimal dcMaxPowerKw,
        List<VehicleConnectorTypeResponse> connectorTypes, int rangeNedcKm) {}
