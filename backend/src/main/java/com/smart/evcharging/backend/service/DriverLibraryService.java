package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class DriverLibraryService {
    private final JdbcClient jdbc;
    public record Favorite(UUID id,String name) {}
    public record SavedTrip(UUID id,String origin,String destination,OffsetDateTime createdAt) {}

    public UUID driver(String email) {
        return jdbc.sql("""
            select id from users where lower(email)=lower(?) and role='driver' and status='active'
              and email_verified and deleted_at is null
            """).param(email).query(UUID.class).optional().orElseThrow(DriverLibraryService::missing);
    }

    public List<Favorite> favorites(UUID driver, int offset, int limit) {
        return jdbc.sql("""
            select s.id,s.name from favorites f join stations s on s.id=f.station_id
            where f.driver_id=? and s.deleted_at is null order by f.created_at desc,s.id limit ? offset ?
            """).params(driver,limit,offset).query(Favorite.class).list();
    }

    public boolean isFavorite(UUID driver, UUID station) {
        return jdbc.sql("select exists(select 1 from favorites where driver_id=? and station_id=?)")
                .params(driver,station).query(Boolean.class).single();
    }

    @Transactional
    public void favorite(UUID driver, UUID station, boolean add) {
        if (add) {
            if (jdbc.sql("""
                    select s.id from stations s join users u on u.id=s.operator_id where s.id=?
                    and s.deleted_at is null and u.role='operator' and u.status='active' and u.deleted_at is null for share of s,u
                    """)
                    .param(station).query(UUID.class).optional().isEmpty()) throw missing();
            jdbc.sql("insert into favorites(driver_id,station_id) values(?,?) on conflict do nothing").params(driver,station).update();
        } else {
            jdbc.sql("delete from favorites where driver_id=? and station_id=?").params(driver,station).update();
        }
    }

    public record TripFilter(String keyword, String origin, String destination, java.time.LocalDate savedOn) {}
    public List<SavedTrip> trips(UUID driver, String keyword, int offset, int limit) {
        return trips(driver,new TripFilter(keyword,null,null,null),offset,limit);
    }

    public List<SavedTrip> trips(UUID driver, TripFilter filters, int offset, int limit) {
        return jdbc.sql("""
            select id,coalesce(origin_address,'') as origin,coalesce(dest_address,'') as destination,created_at
            from trips where user_id=:driver and deleted_at is null and status='saved'
              and strpos(lower(coalesce(origin_address,'') || ' ' || coalesce(dest_address,'')),lower(:keyword))>0
              and strpos(lower(coalesce(origin_address,'')),lower(:origin))>0
              and strpos(lower(coalesce(dest_address,'')),lower(:destination))>0
              and (cast(:day as date) is null or (created_at at time zone 'Asia/Ho_Chi_Minh')::date=:day)
            order by created_at desc,id limit :limit offset :offset
            """).param("driver",driver).param("keyword",empty(filters.keyword())).param("origin",empty(filters.origin()))
                .param("destination",empty(filters.destination())).param("day",filters.savedOn()).param("limit",limit).param("offset",offset).query(SavedTrip.class).list();
    }

    private static String empty(String value) { return value==null ? "" : value; }

    public SavedTrip trip(UUID driver, UUID id) {
        return jdbc.sql("""
            select id,coalesce(origin_address,'') as origin,coalesce(dest_address,'') as destination,created_at
            from trips where user_id=? and id=? and deleted_at is null and status='saved'
            """).params(driver,id).query(SavedTrip.class).optional().orElseThrow(DriverLibraryService::missing);
    }

    @Transactional
    public void deleteTrip(UUID driver, UUID id) {
        if (jdbc.sql("update trips set deleted_at=now(),updated_at=now() where id=? and user_id=? and deleted_at is null and status='saved'")
                .params(id,driver).update()!=1) throw missing();
    }

    public static com.smart.evcharging.backend.common.exception.CustomBusinessException missing() {
        return new CustomBusinessException(ErrorCodes.NOT_FOUND,HttpStatus.NOT_FOUND);
    }
}
