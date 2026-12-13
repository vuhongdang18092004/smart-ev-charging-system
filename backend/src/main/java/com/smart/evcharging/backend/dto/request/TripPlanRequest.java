package com.smart.evcharging.backend.dto.request;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;

public record TripPlanRequest(@NotNull UUID suggestionId, @NotNull Source source,
        @NotNull @Size(max = 5) List<@NotNull @Valid Stop> stops) {
    public enum Source { suggested, manual }
    public record Stop(@NotNull UUID stationId, @NotNull UUID connectorId) {}
    public record Progress(@NotNull UUID suggestionId, @NotNull Source source,
            @NotNull @Size(min = 1, max = 5) List<@NotNull @Valid ProgressStop> stops) {}
    public record ProgressStop(@NotNull UUID stationId, UUID connectorId) {}
    public record StationRoute(@NotNull UUID suggestionId, @NotNull UUID stationId) {
        @JsonAnySetter
        public void rejectUnexpectedField(String name, Object value) {
            throw new IllegalArgumentException("Unexpected route request property");
        }
    }
    public record Save(@NotNull UUID planId) {
        @JsonAnySetter
        public void rejectUnexpectedField(String name, Object value) {
            throw new IllegalArgumentException("Unexpected save request property");
        }
    }
}
