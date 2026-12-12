package com.smart.evcharging.backend.dto.request;

import com.smart.evcharging.backend.common.constants.DomainValues;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public record StationChatRequest(@NotBlank @Size(max = 500) String question, @Valid Criteria context) {
    public record Criteria(
            @Size(max = 120) String stationName, @Size(max = 120) String area,
            @Size(max = 40) String connectorCode, @Pattern(regexp = "AC|DC") String currentType,
            @Pattern(regexp = DomainValues.STATION_STATUSES) String status, Boolean alwaysOpen,
            @PositiveOrZero @Digits(integer = 4, fraction = 2) BigDecimal minPowerKw,
            @PositiveOrZero @Digits(integer = 8, fraction = 2) BigDecimal maxPricePerKwh) {}

    public enum Intent { SEARCH, CLARIFY, OUT_OF_SCOPE }
    public record Interpretation(@NotNull Intent intent, @Valid Criteria criteria) {}
}
