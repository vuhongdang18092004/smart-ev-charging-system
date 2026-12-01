package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.entity.*;
import jakarta.persistence.criteria.Expression;
import java.util.ArrayList;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

public final class StationSearchFilters {
    private static final double EARTH_KM = 6371.0088;
    private StationSearchFilters() {}

    public static Specification<Station> verified(StationFilter f) {
        return (root, query, cb) -> {
            var filters = new ArrayList<Predicate>();
            var operator = root.join("operator");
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
            if (f.minPricePerKwh() != null) filters.add(Boolean.TRUE.equals(f.minPriceExclusive())
                    ? cb.greaterThan(root.get("pricePerKwh"), f.minPricePerKwh())
                    : cb.greaterThanOrEqualTo(root.get("pricePerKwh"), f.minPricePerKwh()));
            if (f.maxPricePerKwh() != null) filters.add(Boolean.TRUE.equals(f.maxPriceExclusive())
                    ? cb.lessThan(root.get("pricePerKwh"), f.maxPricePerKwh())
                    : cb.lessThanOrEqualTo(root.get("pricePerKwh"), f.maxPricePerKwh()));
            if (notEmpty(f.connectorTypeIds()) || f.minPowerKw() != null || f.maxPowerKw() != null
                    || Boolean.TRUE.equals(f.availableConnectorOnly())) {
                var sub = query.subquery(Integer.class);
                var port = sub.from(Connector.class);
                var type = port.join("connectorType");
                var conditions = new ArrayList<Predicate>();
                conditions.add(cb.equal(port.get("station").get("id"), root.get("id")));
                conditions.add(cb.isTrue(type.get("active")));
                if (notEmpty(f.connectorTypeIds())) conditions.add(type.get("id").in(f.connectorTypeIds()));
                if (f.minPowerKw() != null) conditions.add(cb.ge(port.get("powerKw"), f.minPowerKw()));
                if (f.maxPowerKw() != null) conditions.add(cb.le(port.get("powerKw"), f.maxPowerKw()));
                if (Boolean.TRUE.equals(f.availableConnectorOnly())) conditions.add(cb.equal(port.get("status"), "available"));
                sub.select(cb.literal(1)).where(conditions.toArray(Predicate[]::new));
                filters.add(cb.exists(sub));
            }
            if (notEmpty(f.brandIds())) {
                for (var brand : f.brandIds()) {
                    var allowed = query.subquery(Integer.class);
                    var owner = allowed.from(UserAccount.class);
                    var allowedBrand = owner.join("allowedBrands");
                    allowed.select(cb.literal(1)).where(cb.equal(owner.get("id"), operator.get("id")),
                            cb.equal(allowedBrand.get("id"), brand));
                    var profile = query.subquery(String.class);
                    var policy = profile.from(OperatorProfile.class);
                    profile.select(policy.get("accessType")).where(cb.equal(policy.get("userId"), operator.get("id")));
                    Expression<String> operatorAccess = cb.coalesce(profile, "unknown");
                    Expression<String> effective = cb.<String>selectCase()
                            .when(cb.equal(root.get("accessType"), "inherit"), operatorAccess)
                            .otherwise(root.get("accessType"));
                    filters.add(cb.and(cb.notEqual(operatorAccess, "closed"),
                            cb.or(cb.notEqual(operatorAccess, "open_to_specific"), cb.exists(allowed)),
                            cb.or(cb.equal(effective, "open_to_all"),
                                    cb.and(cb.equal(effective, "open_to_specific"), cb.exists(allowed)))));
                }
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

    private static boolean notEmpty(java.util.List<?> ids) {
        return ids != null && !ids.isEmpty();
    }
}
