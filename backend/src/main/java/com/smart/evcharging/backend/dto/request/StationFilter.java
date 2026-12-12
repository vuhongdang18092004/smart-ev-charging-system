package com.smart.evcharging.backend.dto.request;

import com.smart.evcharging.backend.common.constants.DomainValues;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record StationFilter(
        @Size(max = 200) String keyword, UUID operatorId,
        @Pattern(regexp = DomainValues.STATION_STATUSES) String status,
        @Pattern(regexp = DomainValues.LOCATION_TYPES) String locationType,
        @Pattern(regexp = DomainValues.PARKING_FEE_TYPES) String parkingFeeType,
        @Size(max = 200) String area,
        @Size(max = 10) List<@NotNull UUID> operatorIds,
        @Size(max = 10) List<@NotNull UUID> brandIds,
        @Size(max = 10) List<@NotNull UUID> connectorTypeIds,
        @Size(max = 4) List<@Pattern(regexp = DomainValues.STATION_STATUSES) String> statuses,
        @DecimalMin("0") @Digits(integer = 4, fraction = 2) BigDecimal minPowerKw,
        @DecimalMin("0") @Digits(integer = 4, fraction = 2) BigDecimal maxPowerKw,
        @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal minPricePerKwh,
        @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal maxPricePerKwh,
        Boolean minPriceExclusive, Boolean maxPriceExclusive, Boolean availableConnectorOnly,
        @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @DecimalMin("0.1") @DecimalMax("50") Double radiusKm,
        @DecimalMin("-90") @DecimalMax("90") Double south,
        @DecimalMin("-90") @DecimalMax("90") Double north,
        @DecimalMin("-180") @DecimalMax("180") Double west,
        @DecimalMin("-180") @DecimalMax("180") Double east,
        Boolean alwaysOpen,
        @Size(max = 2) List<@NotNull VehicleCategory> vehicleCategories,
        @Size(max = 5) List<@NotNull PowerCategory> powerCategories
) {
    public enum VehicleCategory { VINFAST, OTHER_EV }
    public enum PowerCategory { AC, DC_20_60, DC_60_120, DC_120_180, DC_ABOVE_180 }

    public StationFilter withLocation(Double lat, Double lng, Double radius) {
        return new StationFilter(keyword, operatorId, status, locationType, parkingFeeType, area, operatorIds, brandIds,
                connectorTypeIds, statuses, minPowerKw, maxPowerKw, minPricePerKwh, maxPricePerKwh, minPriceExclusive,
                maxPriceExclusive, availableConnectorOnly, lat, lng, radius,
                south, north, west, east, alwaysOpen, vehicleCategories, powerCategories);
    }

    public StationFilter(String keyword, UUID operatorId, String status, String locationType, String parkingFeeType) {
        this(keyword, operatorId, status, locationType, parkingFeeType, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null);
    }

    public boolean advanced() {
        return area != null || operatorIds != null || brandIds != null || connectorTypeIds != null || statuses != null
                || minPowerKw != null || maxPowerKw != null || minPricePerKwh != null || maxPricePerKwh != null
                || Boolean.TRUE.equals(availableConnectorOnly) || latitude != null || longitude != null || radiusKm != null
                || south != null || north != null || west != null || east != null || alwaysOpen != null
                || vehicleCategories != null || powerCategories != null;
    }
}
