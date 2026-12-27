package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.SavedTripDetail;
import com.smart.evcharging.backend.dto.response.SavedTripDetail.*;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Repository
@RequiredArgsConstructor
public class SavedTripDetailRepository {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    private record Row(UUID id, OffsetDateTime createdAt, Location origin, Location destination,
            UUID planId, OffsetDateTime savedAt, Double distance, Double driving, Double charging,
            Double total, Double energy, java.math.BigDecimal cost, String geometry) {}

    @Transactional(readOnly = true)
    public SavedTripDetail find(UUID driver, UUID tripId) {
        // The current save flow creates exactly one saved plan per trip. Reject ambiguous history.
        List<Row> rows = jdbc.sql("""
                select t.id,t.created_at,t.origin_address,t.origin_lat,t.origin_lng,
                       t.dest_address,t.dest_lat,t.dest_lng,p.id as plan_id,p.saved_at,
                       p.total_distance_km,p.total_drive_time_min,p.total_charge_time_min,
                       p.total_time_min,p.total_energy_kwh,p.total_cost_vnd,p.geometry::text as geometry
                from trips t left join route_plans p on p.trip_id=t.id and p.status='saved'
                where t.id=:id and t.user_id=:driver and t.deleted_at is null and t.status='saved'
                """).param("id", tripId).param("driver", driver).query((r, n) -> new Row(
                        r.getObject("id", UUID.class), r.getObject("created_at", OffsetDateTime.class),
                        new Location(r.getString("origin_address"), number(r, "origin_lat"), number(r, "origin_lng")),
                        new Location(r.getString("dest_address"), number(r, "dest_lat"), number(r, "dest_lng")),
                        r.getObject("plan_id", UUID.class), r.getObject("saved_at", OffsetDateTime.class),
                        number(r, "total_distance_km"), number(r, "total_drive_time_min"),
                        number(r, "total_charge_time_min"), number(r, "total_time_min"),
                        number(r, "total_energy_kwh"), r.getBigDecimal("total_cost_vnd"), r.getString("geometry"))).list();
        if (rows.isEmpty()) throw new CustomBusinessException(ErrorCodes.NOT_FOUND, HttpStatus.NOT_FOUND);
        if (rows.size() > 1) throw new CustomBusinessException(ErrorCodes.CONFLICT, HttpStatus.CONFLICT);
        Row row = rows.getFirst();
        Plan plan = row.planId() == null ? null : new Plan(row.planId(), row.savedAt(), row.distance(),
                row.driving(), row.charging(), row.total(), row.energy(), row.cost(),
                geometry(row.geometry()), stops(row.planId()));
        return new SavedTripDetail(row.id(), row.createdAt(), row.origin(), row.destination(), plan);
    }

    private List<Stop> stops(UUID planId) {
        return jdbc.sql("""
                select rs.sequence,rs.station_id,s.name,s.address,s.lat,s.lng,rs.connector_id,
                       ct.code,ct.name as connector_name,ct.current_type,rs.charge_power_kw,
                       rs.charge_time_min,rs.soc_on_arrival,rs.soc_on_departure,rs.energy_charged_kwh,
                       rs.price_per_kwh_snapshot,rs.cost_vnd,rs.distance_from_prev_km,rs.time_from_prev_min
                from route_stops rs left join stations s on s.id=rs.station_id
                left join connectors c on c.id=rs.connector_id
                left join connector_types ct on ct.id=c.connector_type_id
                where rs.route_plan_id=:plan order by rs.sequence asc
                """).param("plan", planId).query((r, n) -> new Stop(r.getInt("sequence"),
                        r.getObject("station_id", UUID.class), r.getString("name"), r.getString("address"),
                        number(r, "lat"), number(r, "lng"), r.getObject("connector_id", UUID.class),
                        r.getString("code"), r.getString("connector_name"), r.getString("current_type"),
                        number(r, "charge_power_kw"), number(r, "charge_time_min"), number(r, "soc_on_arrival"),
                        number(r, "soc_on_departure"), number(r, "energy_charged_kwh"),
                        r.getBigDecimal("price_per_kwh_snapshot"), r.getBigDecimal("cost_vnd"),
                        number(r, "distance_from_prev_km"), number(r, "time_from_prev_min"))).list();
    }

    private List<Point> geometry(String raw) {
        if (raw == null) return List.of();
        try {
            var node = json.readTree(raw);
            if (!node.isArray()) return List.of();
            List<Point> points = new ArrayList<>();
            for (var item : node) {
                if (!item.path("latitude").isNumber() || !item.path("longitude").isNumber()) return List.of();
                Point p = new Point(item.path("latitude").asDouble(), item.path("longitude").asDouble());
                if (!p.valid()) return List.of();
                points.add(p);
            }
            return List.copyOf(points);
        } catch (RuntimeException ex) {
            return List.of();
        }
    }

    private static Double number(java.sql.ResultSet r, String column) throws java.sql.SQLException {
        java.math.BigDecimal value = r.getBigDecimal(column);
        return value == null ? null : value.doubleValue();
    }
}
