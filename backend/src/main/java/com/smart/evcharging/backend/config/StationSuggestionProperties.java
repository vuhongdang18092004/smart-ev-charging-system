package com.smart.evcharging.backend.config;

import jakarta.validation.constraints.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties("app.station-suggestion")
public record StationSuggestionProperties(
        @DefaultValue("0.10") @DecimalMin("0") double energySafetyFactor,
        @DefaultValue("0.10") @DecimalMin("0") @DecimalMax(value = "1", inclusive = false) double reserveSoc,
        @DefaultValue("0.85") @DecimalMin(value = "0", inclusive = false) @DecimalMax("1") double defaultTargetSoc,
        @DefaultValue("10") @Positive double defaultSearchRadiusKm,
        @DefaultValue("5") @Min(1) @Max(20) int defaultTopK,
        @DefaultValue("20") @Min(1) @Max(20) int maxTopK,
        @DefaultValue("30") @Min(1) @Max(100) int maxMatrixCandidates,
        @DefaultValue("9") @Min(1) @Max(50) int matrixBatchSize,
        @DefaultValue("0.001") @Positive double distanceToleranceKm
) {}
