package com.smart.evcharging.backend.repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class EvKnowledgeRepository {
    private static final String MODELS = """
            select %s as owned_vehicle_id, v.id, v.brand_id, b.name as brand, v.model, v.battery_kwh, v.range_nedc_km,
                   v.consumption_kwh_per_km, v.ac_max_power_kw, v.dc_max_power_kw
            from vehicles_infor v join brands b on b.id=v.brand_id
            """;
    private final JdbcClient jdbc;

    public record Model(UUID ownedVehicleId, UUID id, UUID brandId, String brand, String name, BigDecimal battery, BigDecimal nedc,
            BigDecimal consumption, BigDecimal ac, BigDecimal dc) {}
    public record Standard(String code, String type) {}
    public record Port(String code, String standard, String type, BigDecimal power, String status, boolean matches) {}
    public record Access(boolean operational, String stationPolicy, String operatorPolicy, boolean inAllowedList) {}

    public boolean driver(UUID id) {
        return jdbc.sql("select exists(select 1 from users where id=? and role='driver' and status='active' and deleted_at is null)")
                .param(id).query(Boolean.class).single();
    }

    public List<Model> models(String model, String brand, UUID catalogId) {
        return jdbc.sql(MODELS.formatted("null::uuid") + """
                where v.deleted_at is null and (cast(:id as uuid) is null or v.id=:id)
                  and (cast(:brand as text) is null or lower(b.name)=lower(:brand))
                  and (cast(:name as text) is null or lower(v.model)=lower(:name)
                    or lower(b.name || ' ' || v.model)=lower(:name)
                    or strpos(lower(b.name || ' ' || v.model),lower(:name))>0)
                order by case when lower(v.model)=lower(:name) or lower(b.name || ' ' || v.model)=lower(:name)
                    then 0 else 1 end, b.name,v.model,v.id limit 6
                """).param("id", catalogId).param("brand", brand).param("name", model)
                .query(EvKnowledgeRepository::model).list();
    }

    public List<Model> ownedModels(UUID driver, UUID vehicle, String nickname, String model, String brand) {
        return jdbc.sql(MODELS.formatted("uv.id") + """
                join user_vehicles uv on uv.vehicle_info_id=v.id
                where uv.user_id=:driver and uv.deleted_at is null and v.deleted_at is null
                  and (cast(:id as uuid) is null or uv.id=:id)
                  and (cast(:name as text) is null or lower(uv.name)=lower(:name))
                  and (cast(:model as text) is null or lower(v.model)=lower(:model)
                    or lower(b.name || ' ' || v.model)=lower(:model)
                    or strpos(lower(b.name || ' ' || v.model),lower(:model))>0)
                  and (cast(:brand as text) is null or lower(b.name)=lower(:brand))
                order by uv.created_at,uv.id limit 6
                """).param("driver", driver).param("id", vehicle).param("name", nickname).param("model",model).param("brand",brand)
                .query(EvKnowledgeRepository::model).list();
    }

    private static Model model(java.sql.ResultSet row, int index) throws java.sql.SQLException {
        return new Model(row.getObject("owned_vehicle_id",UUID.class),row.getObject("id",UUID.class),row.getObject("brand_id",UUID.class),
                row.getString("brand"),row.getString("model"),row.getBigDecimal("battery_kwh"),
                row.getBigDecimal("range_nedc_km"),row.getBigDecimal("consumption_kwh_per_km"),
                row.getBigDecimal("ac_max_power_kw"),row.getBigDecimal("dc_max_power_kw"));
    }

    public List<Standard> standards(UUID model) {
        return jdbc.sql("""
                select distinct t.code,t.current_type from vehicle_connector_types v
                join connector_types t on t.id=v.connector_type_id
                where v.vehicle_id=? and t.is_active order by t.code,t.current_type limit 30
                """).param(model).query((row,index)->new Standard(row.getString(1),row.getString(2))).list();
    }

    public List<Port> ports(UUID station, UUID model) {
        return jdbc.sql("""
                select c.code,t.code as standard,t.current_type,c.power_kw,c.status,
                  exists(select 1 from vehicle_connector_types v where v.vehicle_id=:model
                         and v.connector_type_id=t.id) as matches
                from connectors c join connector_types t on t.id=c.connector_type_id
                where c.station_id=:station and t.is_active order by c.id
                """).param("station",station).param("model",model).query((row,index)->new Port(
                row.getString("code"),row.getString("standard"),row.getString("current_type"),
                row.getBigDecimal("power_kw"),row.getString("status"),row.getBoolean("matches"))).list();
    }

    public Access access(UUID station, UUID brand) {
        return jdbc.sql("""
                select s.status='open' and u.role='operator' and u.status='active' and u.deleted_at is null,
                  s.access_type,p.access_type, exists(select 1 from operator_allowed_brands a
                    where a.operator_id=u.id and a.brand_id=:brand)
                from stations s join users u on u.id=s.operator_id
                left join operator_profiles p on p.user_id=u.id
                where s.id=:station and s.deleted_at is null
                """).param("station",station).param("brand",brand)
                .query((row,index)->new Access(row.getBoolean(1),row.getString(2),row.getString(3),
                        row.getBoolean(4))).optional().orElse(null);
    }
}
