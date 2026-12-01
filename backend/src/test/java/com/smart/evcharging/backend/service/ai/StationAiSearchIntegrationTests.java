package com.smart.evcharging.backend.service.ai;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.service.StationService;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import com.smart.evcharging.backend.service.suggestion.VietMapClient;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@EnabledIfEnvironmentVariable(named = "AUTH_INTEGRATION_TEST", matches = "true")
class StationAiSearchIntegrationTests {
    @Autowired JdbcClient jdbc;
    @Autowired AiTools tools;
    @Autowired ObjectMapper json;
    @Autowired StationService stations;
    @MockitoBean VietMapClient map;

    @Test
    void appliesCombinedFiltersToOneConnectorAndReusesNamedLocationForRefinement() {
        UUID driver = account("driver");
        UUID operator = account("operator");
        jdbc.sql("insert into operator_profiles(user_id,access_type) values(?,'open_to_specific')").param(operator).update();
        String name = jdbc.sql("select name from users where id=?").param(operator).query(String.class).single();
        UUID brand = jdbc.sql("insert into brands(name) values('fixture EV') returning id").query(UUID.class).single();
        jdbc.sql("insert into operator_allowed_brands(operator_id,brand_id) values(?,?)").params(operator,brand).update();
        String standard = UUID.randomUUID().toString().substring(0,8);
        UUID type = jdbc.sql("insert into connector_types(code,name,current_type) values(?,?,'DC') returning id")
                .params(standard,standard).query(UUID.class).single();
        UUID wrong = station(operator,"AI mismatch",105.79);
        UUID right = station(operator,"AI match",105.80);
        station(operator,"Out of radius",106.10);
        port(wrong,type,30,"available");
        port(wrong,type,120,"occupied");
        port(right,type,60,"available");
        var session = new StationToolSession(null,null);
        var invocation = new AiTools.Invocation(driver,UUID.randomUUID(),"call",session);
        when(map.resolvePlace(eq("Fixture campus"),any())).thenReturn(new VietMapClient.ResolvedPlace(new Point(21,105.8),List.of()));
        var result = tools.execute("search_stations",invocation,json.readTree("""
                {"area":"Hà Đông","location_name":"Fixture campus","radius_km":5,"operator_names":["%s"],
                "brand_names":["fixture EV"],"connector_codes":["%s"],"min_power_kw":60,"max_power_kw":120,
                "available_connector_only":true,"max_price_per_kwh":5000,"max_price_exclusive":true,"statuses":["open"]}
                """.formatted(name,standard)),new CancellationToken()).output();
        assertEquals(1,result.path("total_count").asInt());
        assertEquals(List.of(right),session.previous.stationIds());
        assertEquals(2,session.actions.size());
        assertEquals(right,stations.search(session.previous.filters(),PageRequest.of(0,1),true).content().getFirst().id());
        tools.execute("search_stations",invocation,json.readTree("{\"refine\":true,\"radius_km\":10}"),new CancellationToken());
        verify(map,times(1)).resolvePlace(any(),any());
        var detail = tools.execute("get_station_details",invocation,json.readTree("{\"result_number\":1}"),new CancellationToken()).output();
        assertEquals("AI match",detail.path("name").asText());
        tools.execute("get_station_details",invocation,json.readTree("{\"previous_station\":true,\"navigate\":true}"),new CancellationToken());
        assertEquals("OPEN_NAVIGATION",session.actions.getFirst().type().name());
    }

    @Test
    void gpsStaysInMemoryAndInactiveOperatorsDoNotMatch() {
        UUID driver = account("driver");
        UUID operator = account("operator");
        UUID included = station(operator,"AI GPS fixture",105.8);
        UUID excluded = station(operator,"AI GPS removed",105.8);
        jdbc.sql("update stations set deleted_at=now() where id=?").param(excluded).update();
        var call = json.readTree("{\"keyword\":\"AI GPS\",\"use_current_location\":true,\"radius_km\":5}");
        var absent = new StationToolSession(null,null);
        assertEquals("CURRENT_LOCATION_REQUIRED", tools.execute("search_stations",
                new AiTools.Invocation(driver,UUID.randomUUID(),"missing",absent),call,new CancellationToken()).output().path("status").asText());
        var session = new StationToolSession(new Point(21,105.8),null);
        var invocation = new AiTools.Invocation(driver,UUID.randomUUID(),"gps",session);
        assertEquals(1, tools.execute("search_stations",invocation,call,new CancellationToken()).output().path("total_count").asInt());
        assertEquals(List.of(included),session.previous.stationIds());
        assertNull(session.previous.filters().latitude());
        assertNull(session.previous.filters().longitude());
        jdbc.sql("update users set status='banned' where id=?").param(operator).update();
        assertEquals(0, tools.execute("search_stations",invocation,call,new CancellationToken()).output().path("total_count").asInt());
        verifyNoInteractions(map);
    }

    private UUID account(String role) {
        String name = UUID.randomUUID().toString();
        return jdbc.sql("insert into users(name,email,password_hash,role,email_verified) values(?,?,'fixture',?,true) returning id")
                .params(name,name+"@example.test",role).query(UUID.class).single();
    }

    private UUID station(UUID operator,String name,double longitude) {
        return jdbc.sql("""
                insert into stations(operator_id,name,address,lat,lng,access_type,price_per_kwh,status)
                values(?,?,'Hà Đông',21,?,'inherit',4000,'open') returning id
                """).params(operator,name,longitude).query(UUID.class).single();
    }

    private void port(UUID station, UUID type, int power,String status) {
        jdbc.sql("insert into connectors(station_id,connector_type_id,power_kw,status) values(?,?,?,?)").params(station,type,power,status).update();
    }
}
