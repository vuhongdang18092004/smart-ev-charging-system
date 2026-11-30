package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.StationSuggestionRequest;
import com.smart.evcharging.backend.dto.response.TripWorkflowResponse.Preview;
import com.smart.evcharging.backend.dto.response.TripWorkflowResponse.Saved;
import com.smart.evcharging.backend.service.suggestion.StationRanker.Weights;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Trip;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Repository
@RequiredArgsConstructor
public class SavedTripRepository {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    @Transactional
    public Saved save(String email, StationSuggestionRequest request, Trip input, Preview preview,
            Integer rank, Double score, Weights weights, double target, double reserve, double corridor) {
        UUID driver = jdbc.sql("""
                select u.id from users u join user_vehicles uv on uv.user_id=u.id
                where lower(u.email)=lower(?) and u.role='driver' and u.status='active' and u.deleted_at is null
                  and uv.id=? and uv.deleted_at is null and uv.vehicle_info_id=?
                for share of u,uv
                """).params(email, request.userVehicleId(), input.modelId()).query(UUID.class).optional()
                .orElseThrow(() -> new CustomBusinessException(ErrorCodes.NOT_FOUND, HttpStatus.NOT_FOUND));
        UUID trip = jdbc.sql("""
                insert into trips(user_id,vehicle_id,user_vehicle_id,origin_lat,origin_lng,origin_address,dest_lat,dest_lng,dest_address,
                    soc_start,q_max,reserve_soc,weights,search_radius_km,status)
                values(?,?,?,?,?,?,?,?,?,?,?,?,cast(? as jsonb),?,'saved') returning id
                """)
                .params(driver,input.modelId(),request.userVehicleId(),input.origin().latitude(),input.origin().longitude(),request.origin().address(),
                        input.destination().latitude(),input.destination().longitude(),request.destination().address(),
                        input.initialSoc(), target, reserve, json.writeValueAsString(weights), corridor).query(UUID.class).single();
        UUID plan = jdbc.sql("""
                insert into route_plans(id,trip_id,source,rank,num_stops,total_distance_km,total_drive_time_min,
                    total_charge_time_min,total_wait_time_min,total_time_min,total_energy_kwh,total_cost_vnd,wsm_score,geometry)
                values(?,?,?,?,?,?,?,?,?,?,?,?,?,cast(? as jsonb)) returning id
                """).params(preview.planId(),trip,preview.source().name(),rank,preview.stops().size(),preview.distanceKm(),
                        preview.drivingMinutes(),preview.chargingMinutes(),preview.stops().isEmpty() ? 0 : null,
                        preview.estimatedMinutes(),preview.energyKwh(),preview.costVnd(),score,json.writeValueAsString(preview.polyline()))
                .query(UUID.class).single();
        for (int index = 0; index < preview.stops().size(); index++) {
            var stop = preview.stops().get(index);
            jdbc.sql("""
                    insert into route_stops(route_plan_id,sequence,station_id,connector_id,distance_from_prev_km,
                        time_from_prev_min,soc_on_arrival,soc_on_departure,energy_charged_kwh,charge_power_kw,
                        charge_time_min,wait_time_min,price_per_kwh_snapshot,cost_vnd)
                    values(?,?,?,?,?,?,?,?,?,?,?,null,?,?)
                    """).params(plan,index + 1,stop.stationId(),stop.connectorId(),stop.distanceKm(),stop.drivingMinutes(),
                            stop.arrivalSoc(),stop.departureSoc(),stop.energyKwh(),stop.powerKw(),stop.chargingMinutes(),
                            stop.pricePerKwh(),stop.costVnd()).update();
        }
        return new Saved(trip, plan);
    }
}
