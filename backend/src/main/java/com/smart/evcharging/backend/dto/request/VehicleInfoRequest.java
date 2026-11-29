package com.smart.evcharging.backend.dto.request;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.UUID;
import java.util.List;

public record VehicleInfoRequest(
        @NotNull UUID brandId,
        @NotBlank @Size(max = 100) String model,
        @NotNull @Positive @Digits(integer = 6, fraction = 2) BigDecimal batteryKwh,
        @NotNull @PositiveOrZero Integer rangeNedcKm,
        @Positive @Digits(integer = 2, fraction = 3) BigDecimal consumptionKwhPerKm,
        @Positive @Digits(integer = 3, fraction = 2) BigDecimal acMaxPowerKw,
        @Positive @Digits(integer = 4, fraction = 2) BigDecimal dcMaxPowerKw,
        List<@NotNull UUID> connectorTypeIds
) {}
