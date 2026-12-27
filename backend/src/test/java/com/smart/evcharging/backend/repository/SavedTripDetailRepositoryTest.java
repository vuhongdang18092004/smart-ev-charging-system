package com.smart.evcharging.backend.repository;

import static org.junit.jupiter.api.Assertions.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.service.DriverLibraryService;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.json.JsonMapper;

@Testcontainers(disabledWithoutDocker = true)
class SavedTripDetailRepositoryTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:18");

    private SavedTripDetailRepository repository;
    private DriverLibraryService library;
    private JdbcTemplate jdbc;
    private UUID driver, trip, plan;

    @BeforeEach
    void setup() {
        var ds = new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        jdbc = new JdbcTemplate(ds);
        jdbc.execute("""
                drop table if exists route_stops, route_plans, trips, connectors, connector_types, stations;
                create table trips(id uuid primary key,user_id uuid,status text,deleted_at timestamptz,updated_at timestamptz,
                  created_at timestamptz default now(),origin_address text,origin_lat numeric,origin_lng numeric,
                  dest_address text,dest_lat numeric,dest_lng numeric);
                create table route_plans(id uuid primary key,trip_id uuid references trips(id) on delete cascade,status text,saved_at timestamptz default now(),
                  total_distance_km numeric,total_drive_time_min numeric,total_charge_time_min numeric,
                  total_time_min numeric,total_energy_kwh numeric,total_cost_vnd numeric,geometry jsonb);
                create table stations(id uuid primary key,name text,address text,lat numeric,lng numeric);
                create table connector_types(id uuid primary key,code text,name text,current_type text);
                create table connectors(id uuid primary key,connector_type_id uuid);
                create table route_stops(route_plan_id uuid references route_plans(id) on delete cascade,sequence int,station_id uuid,connector_id uuid,
                  charge_power_kw numeric,charge_time_min numeric,soc_on_arrival numeric,soc_on_departure numeric,
                  energy_charged_kwh numeric,price_per_kwh_snapshot numeric,cost_vnd numeric,
                  distance_from_prev_km numeric,time_from_prev_min numeric);
                """);
        driver = UUID.randomUUID(); trip = UUID.randomUUID(); plan = UUID.randomUUID();
        jdbc.update("insert into trips(id,user_id,status,origin_address,dest_address,origin_lat,origin_lng,dest_lat,dest_lng) values(?,?,'saved','A','B',10,106,11,107)", trip, driver);
        jdbc.update("insert into route_plans(id,trip_id,status,total_distance_km,geometry) values(?,?,'saved',100,'[{\"latitude\":10,\"longitude\":106}]')", plan, trip);
        repository = new SavedTripDetailRepository(JdbcClient.create(ds), JsonMapper.builder().build());
        library = new DriverLibraryService(JdbcClient.create(ds));
    }

    @Test
    void ownershipAndMissingTripAreIndistinguishable() {
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(CustomBusinessException.class,
                () -> repository.find(UUID.randomUUID(), trip)).getStatus());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(CustomBusinessException.class,
                () -> repository.find(driver, UUID.randomUUID())).getStatus());
    }

    @Test
    void returnsZeroOneAndMultipleStopsInSequence() {
        assertTrue(repository.find(driver, trip).plan().stops().isEmpty());
        UUID station = UUID.randomUUID();
        jdbc.update("insert into stations values(?,'Station','Address',10,106)", station);
        jdbc.update("insert into route_stops(route_plan_id,sequence,station_id,connector_id) values(?,?,?,?)",
                plan, 2, station, UUID.randomUUID());
        assertEquals(2, repository.find(driver, trip).plan().stops().getFirst().sequence());
        jdbc.update("insert into route_stops(route_plan_id,sequence,station_id,connector_id) values(?,?,?,?)",
                plan, 1, station, UUID.randomUUID());
        var detail = repository.find(driver, trip);
        assertEquals("A", detail.origin().address());
        assertEquals("B", detail.destination().address());
        assertEquals(java.util.List.of(1, 2), detail.plan().stops().stream().map(s -> s.sequence()).toList());
        assertEquals("Station", detail.plan().stops().getFirst().stationName());
        assertEquals(1, detail.plan().geometry().size());
    }

    @Test
    void rejectsAmbiguousSavedPlans() {
        jdbc.update("insert into route_plans(id,trip_id,status) values(?,?,'saved')", UUID.randomUUID(), trip);
        assertEquals(HttpStatus.CONFLICT, assertThrows(CustomBusinessException.class,
                () -> repository.find(driver, trip)).getStatus());
    }

    @Test
    void deletionIsOwnerScopedAndRetainsLinkedHistory() {
        UUID otherTrip = UUID.randomUUID();
        UUID otherPlan = UUID.randomUUID();
        UUID station = UUID.randomUUID();
        jdbc.update("insert into trips(id,user_id,status) values(?,?,'saved')", otherTrip, UUID.randomUUID());
        jdbc.update("insert into route_plans(id,trip_id,status) values(?,?,'saved')", otherPlan, otherTrip);
        jdbc.update("insert into stations values(?,'Shared','Address',10,106)", station);
        for (int i = 1; i <= 3; i++) {
            jdbc.update("insert into route_stops(route_plan_id,sequence,station_id) values(?,?,?)", plan, i, station);
        }
        jdbc.update("insert into route_stops(route_plan_id,sequence,station_id) values(?,?,?)", otherPlan, 1, station);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(CustomBusinessException.class,
                () -> library.deleteTrip(UUID.randomUUID(), trip)).getStatus());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(CustomBusinessException.class,
                () -> library.deleteTrip(driver, UUID.randomUUID())).getStatus());
        library.deleteTrip(driver, trip);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(CustomBusinessException.class,
                () -> repository.find(driver, trip)).getStatus());
        assertEquals(2, jdbc.queryForObject("select count(*) from route_plans", Integer.class));
        assertEquals(4, jdbc.queryForObject("select count(*) from route_stops", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from stations", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from trips where id=? and deleted_at is null", Integer.class, otherTrip));
    }

    @Test
    void deletesTripsWithZeroOrOneStopWithoutRemovingChildren() {
        library.deleteTrip(driver, trip);
        UUID singleTrip = UUID.randomUUID();
        UUID singlePlan = UUID.randomUUID();
        jdbc.update("insert into trips(id,user_id,status) values(?,?,'saved')", singleTrip, driver);
        jdbc.update("insert into route_plans(id,trip_id,status) values(?,?,'saved')", singlePlan, singleTrip);
        jdbc.update("insert into route_stops(route_plan_id,sequence) values(?,1)", singlePlan);
        library.deleteTrip(driver, singleTrip);
        assertEquals(2, jdbc.queryForObject("select count(*) from trips where deleted_at is not null", Integer.class));
        assertEquals(2, jdbc.queryForObject("select count(*) from route_plans", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from route_stops", Integer.class));
    }
}
