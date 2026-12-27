package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.service.suggestion.SuggestionData.*;
import com.smart.evcharging.backend.dto.request.StationSuggestionRequest;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@RequiredArgsConstructor
public class StationSuggestionRepository {
    private final JdbcClient jdbc;
    private final VehicleInfoRepository vehicles;

    @Transactional(readOnly = true)
    public Optional<Trip> ownedTrip(UUID id, String email) {
        return jdbc.sql("""
                select t.origin_lat,t.origin_lng,t.dest_lat,t.dest_lng,t.soc_start,t.q_max,
                       t.search_radius_km,t.weights::text as weights,t.vehicle_id,t.reserve_soc
                from trips t
                join users u on u.id=t.user_id
                where t.id=:id and t.deleted_at is null and lower(u.email)=lower(:email)
                      and u.role='driver' and u.deleted_at is null and u.status='active'
                """).param("id", id).param("email", email).query((r, row) -> new TripReference(
                new Point(r.getDouble("origin_lat"), r.getDouble("origin_lng")),
                new Point(r.getDouble("dest_lat"), r.getDouble("dest_lng")),
                r.getDouble("soc_start"), decimal(r, "q_max"),
                decimal(r, "search_radius_km"), r.getString("weights"),
                r.getObject("vehicle_id", UUID.class), decimal(r, "reserve_soc")
        )).optional().map(this::withVehicle);
    }

    @Transactional(readOnly = true)
    public Optional<Trip> fromOwnedVehicle(String email, StationSuggestionRequest request, String weights) {
        return jdbc.sql("""
                select uv.vehicle_info_id from user_vehicles uv
                join users u on u.id=uv.user_id
                where uv.id=:id and uv.deleted_at is null and lower(u.email)=lower(:email)
                    and u.role='driver' and u.status='active' and u.deleted_at is null
                """).param("id", request.userVehicleId()).param("email", email).query(UUID.class).optional()
                .map(model -> withVehicle(new TripReference(request.origin().point(),
                        request.destination() == null ? null : request.destination().point(), request.initialSoc(),
                        request.targetSoc(), request.searchRadiusKm(), weights, model, request.reserveSoc())));
    }

    private Trip withVehicle(TripReference trip) {
        var vehicle = vehicles.findOne((root, query, cb) -> cb.and(
                cb.equal(root.get("id"), trip.vehicleId()), cb.isNull(root.get("deletedAt")))).orElse(null);
        if (vehicle == null) {
            return new Trip(trip.origin(), trip.destination(), trip.soc(), trip.targetSoc(), trip.corridor(),
                    trip.weights(), null, null, 0, 0, null, null, null, trip.reserveSoc());
        }
        return new Trip(trip.origin(), trip.destination(), trip.soc(), trip.targetSoc(), trip.corridor(),
                trip.weights(), vehicle.getId(), vehicle.getBrand().getId(), vehicle.getBatteryKwh().doubleValue(),
                vehicle.getRangeNedcKm(), asDouble(vehicle.getConsumptionKwhPerKm()),
                asDouble(vehicle.getAcMaxPowerKw()), asDouble(vehicle.getDcMaxPowerKw()), trip.reserveSoc());
    }

    private record TripReference(Point origin, Point destination, double soc, Double targetSoc, Double corridor,
            String weights, UUID vehicleId, Double reserveSoc) {}

    public boolean hasConnectorTypes(UUID model) {
        return jdbc.sql("select exists (select 1 from vehicle_connector_types where vehicle_id=:id)")
                .param("id", model).query(Boolean.class).single();
    }

    public List<Port> ports(Trip trip, Bounds bounds) {
        return ports(trip, bounds, null);
    }

    public List<Port> ports(Trip trip, Bounds bounds, UUID connectorId) {
        return ports(trip, bounds, connectorId, null);
    }

    public List<Port> portsAtStation(Trip trip, UUID stationId, UUID connectorId) {
        return ports(trip, new Bounds(-90, 90, -180, 180), connectorId, stationId);
    }

    private List<Port> ports(Trip trip, Bounds bounds, UUID connectorId, UUID stationId) {
        return jdbc.sql("""
                select s.id as station_id,s.name,s.address,s.lat,s.lng,s.price_per_kwh,s.status as station_status,
                       u.id as operator_id,u.name as operator_name,op.logo_url as operator_logo_url,c.id as connector_id,
                       c.status as connector_status,c.power_kw,ct.id as connector_type_id,
                       ct.code,ct.name as type_name,ct.current_type
                from stations s
                join users u on u.id=s.operator_id
                left join operator_profiles op on op.user_id=u.id
                join connectors c on c.station_id=s.id
                join connector_types ct on ct.id=c.connector_type_id
                join vehicle_connector_types vc on vc.connector_type_id=ct.id and vc.vehicle_id=:model
                cross join lateral (
                    select case when s.access_type='inherit' then op.access_type else s.access_type end as access_type
                ) access
                where s.deleted_at is null and s.status='open'
                  and u.role='operator' and u.status='active' and u.deleted_at is null
                  and s.lat between :minLat and :maxLat and s.lng between :minLng and :maxLng
                  and (cast(:connector as uuid) is null or c.id=:connector)
                  and (cast(:station as uuid) is null or s.id=:station)
                  and ct.is_active and c.status in ('available','occupied')
                  and op.access_type is distinct from 'closed'
                  and (op.access_type is distinct from 'open_to_specific' or exists (
                      select 1 from operator_allowed_brands b where b.operator_id=u.id and b.brand_id=:brand))
                  and (access.access_type='open_to_all' or (access.access_type='open_to_specific' and exists (
                      select 1 from operator_allowed_brands b where b.operator_id=u.id and b.brand_id=:brand)))
                order by s.id,c.id
                """).param("model", trip.modelId()).param("brand", trip.brandId()).param("connector", connectorId)
                .param("station", stationId)
                .param("minLat", bounds.minLat()).param("maxLat", bounds.maxLat())
                .param("minLng", bounds.minLng()).param("maxLng", bounds.maxLng())
                .query((r, row) -> new Port(
                        r.getObject("station_id", UUID.class), r.getString("name"), r.getString("address"),
                        new Point(r.getDouble("lat"), r.getDouble("lng")), r.getBigDecimal("price_per_kwh"),
                        r.getString("station_status"), r.getObject("operator_id", UUID.class), r.getString("operator_name"),
                        r.getObject("connector_id", UUID.class), r.getString("connector_status"),
                        decimal(r, "power_kw"), r.getObject("connector_type_id", UUID.class),
                        r.getString("code"), r.getString("type_name"), r.getString("current_type"), r.getString("operator_logo_url")
                )).list();
    }
    private static Double decimal(java.sql.ResultSet row, String column) throws java.sql.SQLException {
        return asDouble(row.getBigDecimal(column));
    }

    private static Double asDouble(java.math.BigDecimal value) {
        return value == null ? null : value.doubleValue();
    }
}
