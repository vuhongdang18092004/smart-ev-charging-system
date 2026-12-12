package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.dto.request.StationFilter.PowerCategory;
import com.smart.evcharging.backend.dto.request.StationFilter.VehicleCategory;
import com.smart.evcharging.backend.entity.*;
import jakarta.persistence.criteria.*;
import java.math.BigDecimal;
import java.util.ArrayList;
import org.springframework.data.jpa.domain.Specification;

public final class StationSearchFilters {
    private static final double EARTH_KM = 6371.0088;
    private StationSearchFilters() {}

    public static Specification<Station> verified(StationFilter f) {
        return (root, query, cb) -> {
            var filters = new ArrayList<Predicate>();
            Join<Station, UserAccount> operator = root.join("operator");
            filters.add(cb.equal(operator.get("role"), "operator"));
            filters.add(cb.equal(operator.get("status"), "active"));
            filters.add(cb.isNull(operator.get("deletedAt")));
            if (f.area() != null) {
                String area = f.area().strip().toLowerCase(java.util.Locale.ROOT)
                        .replace("!", "!!").replace("%", "!%").replace("_", "!_");
                filters.add(cb.like(cb.lower(root.get("address")), "%" + area + "%", '!'));
            }
            if (notEmpty(f.operatorIds())) filters.add(operator.get("id").in(f.operatorIds()));
            if (notEmpty(f.statuses())) filters.add(root.get("status").in(f.statuses()));
            if (Boolean.TRUE.equals(f.alwaysOpen())) filters.add(cb.isTrue(root.get("is24_7")));
            if (f.south() != null) {
                filters.add(cb.between(root.get("lat"), f.south(), f.north()));
                Path<Double> longitude = root.get("lng");
                filters.add(f.west() < f.east() ? cb.between(longitude, f.west(), f.east())
                        : cb.or(cb.ge(longitude, f.west()), cb.le(longitude, f.east())));
            }
            if (notEmpty(f.vehicleCategories())) filters.add(vehicleAccess(f, root, operator, query, cb));
            if (f.minPricePerKwh() != null) filters.add(Boolean.TRUE.equals(f.minPriceExclusive())
                    ? cb.greaterThan(root.get("pricePerKwh"), f.minPricePerKwh())
                    : cb.greaterThanOrEqualTo(root.get("pricePerKwh"), f.minPricePerKwh()));
            if (f.maxPricePerKwh() != null) filters.add(Boolean.TRUE.equals(f.maxPriceExclusive())
                    ? cb.lessThan(root.get("pricePerKwh"), f.maxPricePerKwh())
                    : cb.lessThanOrEqualTo(root.get("pricePerKwh"), f.maxPricePerKwh()));
            if (notEmpty(f.connectorTypeIds()) || f.minPowerKw() != null || f.maxPowerKw() != null
                    || Boolean.TRUE.equals(f.availableConnectorOnly()) || notEmpty(f.powerCategories())) {
                var sub = query.subquery(Integer.class);
                var port = sub.from(Connector.class);
                Join<Connector, ConnectorType> type = port.join("connectorType");
                var conditions = new ArrayList<Predicate>();
                conditions.add(cb.equal(port.get("station").get("id"), root.get("id")));
                conditions.add(cb.isTrue(type.get("active")));
                if (notEmpty(f.connectorTypeIds())) conditions.add(type.get("id").in(f.connectorTypeIds()));
                if (f.minPowerKw() != null) conditions.add(cb.ge(port.get("powerKw"), f.minPowerKw()));
                if (f.maxPowerKw() != null) conditions.add(cb.le(port.get("powerKw"), f.maxPowerKw()));
                if (Boolean.TRUE.equals(f.availableConnectorOnly())) conditions.add(cb.equal(port.get("status"), "available"));
                if (notEmpty(f.powerCategories())) {
                    conditions.add(cb.or(f.powerCategories().stream().map(category -> chargingPower(category, port, type, cb))
                            .toArray(Predicate[]::new)));
                }
                sub.select(cb.literal(1)).where(conditions.toArray(Predicate[]::new));
                filters.add(cb.exists(sub));
            }
            if (notEmpty(f.brandIds())) {
                for (var brand : f.brandIds()) filters.add(accessForBrand(query, root, operator, cb.literal(brand), cb));
            }
            if (f.radiusKm() != null) {
                double lat = Math.toRadians(f.latitude());
                double pad = Math.toDegrees(f.radiusKm() / EARTH_KM);
                filters.add(cb.between(root.get("lat"), f.latitude() - pad, f.latitude() + pad));
                var latRad = cb.function("radians", Double.class, root.get("lat"));
                var lngRad = cb.function("radians", Double.class, cb.diff(root.<Double>get("lng"), f.longitude()));
                var dot = cb.sum(cb.prod(cb.function("sin", Double.class, latRad), Math.sin(lat)),
                        cb.prod(cb.prod(cb.function("cos", Double.class, latRad), Math.cos(lat)),
                                cb.function("cos", Double.class, lngRad)));
                filters.add(cb.ge(dot, Math.cos(f.radiusKm() / EARTH_KM)));
            }
            return cb.and(filters.toArray(Predicate[]::new));
        };
    }

    private static Predicate chargingPower(PowerCategory category, Root<Connector> port,
            Join<Connector, ConnectorType> type, CriteriaBuilder cb) {
        Path<BigDecimal> power = port.get("powerKw");
        if (category == PowerCategory.AC) return cb.equal(type.get("currentType"), "AC");
        Predicate range = switch (category) {
            case DC_20_60 -> cb.between(power, BigDecimal.valueOf(20), BigDecimal.valueOf(60));
            case DC_60_120 -> cb.and(cb.gt(power, 60), cb.le(power, 120));
            case DC_120_180 -> cb.and(cb.gt(power, 120), cb.le(power, 180));
            case DC_ABOVE_180 -> cb.gt(power, 180);
            case AC -> throw new IllegalArgumentException();
        };
        return cb.and(cb.equal(type.get("currentType"), "DC"), range);
    }

    private static Predicate vehicleAccess(StationFilter f, Root<Station> station, Join<Station, UserAccount> operator,
            CriteriaQuery<?> query, CriteriaBuilder cb) {
        var compatible = query.subquery(Integer.class);
        var model = compatible.from(VehicleInfo.class);
        Join<VehicleInfo, Brand> brand = model.join("brand");
        Join<VehicleInfo, ConnectorType> supported = model.join("connectorTypes");
        var port = compatible.from(Connector.class);

        Predicate vinfast = cb.equal(cb.lower(cb.trim(brand.get("name"))), "vinfast");
        Predicate category = f.vehicleCategories().containsAll(java.util.List.of(VehicleCategory.values()))
                ? cb.conjunction() : f.vehicleCategories().contains(VehicleCategory.VINFAST) ? vinfast : cb.not(vinfast);
        compatible.select(cb.literal(1)).where(cb.isNull(model.get("deletedAt")), category,
                cb.equal(port.get("station").get("id"), station.get("id")),
                cb.equal(port.get("connectorType").get("id"), supported.get("id")),
                cb.isTrue(supported.get("active")), port.get("status").in("available", "occupied"),
                accessForBrand(compatible, station, operator, brand.get("id"), cb));
        return cb.exists(compatible);
    }

    private static Predicate accessForBrand(CommonAbstractCriteria query, Root<Station> station,
            Join<Station, UserAccount> operator, Expression<java.util.UUID> brandId, CriteriaBuilder cb) {
        var allowed = query.subquery(Integer.class);
        var owner = allowed.from(UserAccount.class);
        var permitted = owner.join("allowedBrands");
        allowed.select(cb.literal(1)).where(cb.equal(owner.get("id"), operator.get("id")),
                cb.equal(permitted.get("id"), brandId));
        var profile = query.subquery(String.class);
        var policy = profile.from(OperatorProfile.class);
        profile.select(policy.get("accessType")).where(cb.equal(policy.get("userId"), operator.get("id")));
        Expression<String> operatorAccess = cb.coalesce(profile, "unknown");
        Expression<String> effective = cb.<String>selectCase()
                .when(cb.equal(station.get("accessType"), "inherit"), operatorAccess).otherwise(station.get("accessType"));
        return cb.and(cb.notEqual(operatorAccess, "closed"),
                cb.or(cb.notEqual(operatorAccess, "open_to_specific"), cb.exists(allowed)),
                cb.or(cb.equal(effective, "open_to_all"),
                        cb.and(cb.equal(effective, "open_to_specific"), cb.exists(allowed))));
    }

    private static boolean notEmpty(java.util.List<?> ids) {
        return ids != null && !ids.isEmpty();
    }
}
