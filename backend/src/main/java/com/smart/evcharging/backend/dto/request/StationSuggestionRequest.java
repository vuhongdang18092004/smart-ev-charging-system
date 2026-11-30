package com.smart.evcharging.backend.dto.request;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.UUID;

public record StationSuggestionRequest(
        @NotNull @JsonAlias("userVehicleId") UUID userVehicleId,
        @NotNull @Valid Coordinates origin,
        @Valid Coordinates destination,
        @NotNull @DecimalMin("0") @DecimalMax("1") @JsonAlias("initialSoc") Double initialSoc,
        @DecimalMin("0") @DecimalMax("1") @JsonAlias("targetSoc") Double targetSoc,
        @DecimalMin("0") @DecimalMax("0.5") @JsonAlias("reserveSoc") Double reserveSoc,
        @Valid Weights weights,
        @JsonAlias("searchRadiusKm") Double searchRadiusKm,
        @Min(1) @Max(20) @JsonAlias("topK") Integer topK) {

    public record Coordinates(
            @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
            @Size(max = 200) String address) {
        public Point point() { return new Point(latitude, longitude); }
    }

    public record Weights(@NotNull @PositiveOrZero Double d, @NotNull @PositiveOrZero Double t,
            @NotNull @PositiveOrZero Double c) {}
}
