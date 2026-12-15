package com.smart.evcharging.backend;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.common.exception.AuthDeliveryException;
import com.smart.evcharging.backend.dto.request.AuthRequests.*;
import com.smart.evcharging.backend.dto.request.StationChatRequest;
import com.smart.evcharging.backend.dto.response.AuthSessionResponse;
import com.smart.evcharging.backend.service.AuthService;
import com.smart.evcharging.backend.service.StationChatInterpreter;
import com.smart.evcharging.backend.service.suggestion.VietMapClient;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.*;
import java.util.List;
import java.util.Set;
import java.net.URI;
import java.net.http.*;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@org.springframework.test.context.TestPropertySource(properties = {
        "app.mail.provider=smtp", "spring.mail.username=sender@example.test", "spring.mail.password=fixture"
})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@EnabledIfEnvironmentVariable(named = "AUTH_INTEGRATION_TEST", matches = "true")
class AuthIntegrationTests {
    @Autowired AuthService auth;
    @MockitoBean JavaMailSender mail;
    @MockitoBean VietMapClient vietMap;
    @MockitoBean StationChatInterpreter stationChat;
    @Autowired JdbcClient jdbc;
    @Value("${spring.datasource.url}") String jdbcUrl;
    @Value("${spring.datasource.username}") String jdbcUser;
    @Value("${spring.datasource.password}") String jdbcPassword;
    @Value("${local.server.port}") int port;

    @Test
    void driverOtpRotationReplayAndLogout() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        String password = "test-fixture-password";
        auth.register(new Registration("Fixture Driver", email, password));
        assertBusinessCode("error.email-verification-required", () -> auth.login(new Login(email, password, "mobile")));
        auth.resend(email);
        String code = capturedCode();
        String wrong = code.equals("123456") ? "654321" : "123456";
        assertBusinessCode("error.invalid-otp", () -> auth.verify(new Verification(email, wrong)));
        auth.verify(new Verification(email, code));
        assertBusinessCode("error.invalid-otp", () -> auth.verify(new Verification(email, code)));
        assertBusinessCode("error.account-disabled", () -> auth.login(new Login(email, password, "web")));

        AuthSessionResponse login = auth.login(new Login(email, password, "mobile"));
        assertEquals(200, get("/api/auth/me", login.accessToken()));
        assertEquals(200, get("/api/membership/me", login.accessToken()));
        assertEquals(30, jdbc.sql("select free_remaining from driver_memberships where user_id=?")
                .param(login.user().id()).query(Integer.class).single());
        assertEquals(403, get("/api/admin/membership/config", login.accessToken()));
        assertEquals(403, get("/api/vehicles-infor", login.accessToken()));
        AuthSessionResponse rotated = auth.refresh(new Refresh(login.refreshToken(), "mobile"));
        assertNotEquals(login.refreshToken(), rotated.refreshToken());
        assertBusinessCode("error.invalid-session", () -> auth.refresh(new Refresh(login.refreshToken(), "mobile")));
        assertEquals(401, get("/api/auth/me", rotated.accessToken()));

        AuthSessionResponse independent = auth.login(new Login(email, password, "mobile"));
        auth.logout(new Refresh(independent.refreshToken(), "mobile"));
        assertEquals(401, get("/api/auth/me", independent.accessToken()));
    }

    @Test
    void loginRejectsWrongPasswordForVerifiedDriver() throws Exception {
        var driver = fixtureSession("driver");
        String body = """
                {"email":"%s","password":"wrong-fixture-password","client":"mobile"}
                """.formatted(driver.user().email());

        assertEquals(401, request("/api/auth/login", "POST", body, null));
        assertBusinessCode("error.invalid-credentials",
                () -> auth.login(new Login(driver.user().email(), "wrong-fixture-password", "mobile")));
    }

    @Test
    void driverSearchesStationByKeywordAndReadsItsDetails() throws Exception {
        var driver = fixtureSession("driver");
        UUID operator = fixtureSession("operator").user().id();
        UUID matching = station(operator);
        UUID unrelated = station(operator);
        String keyword = "Station" + UUID.randomUUID().toString().substring(0, 8);
        jdbc.sql("update stations set name=?, price_per_kwh=3500 where id=?").params(keyword, matching).update();
        UUID type = connectorType("DC");
        jdbc.sql("insert into connectors(station_id,connector_type_id,power_kw,code) values(?,?,60,'SEARCH-01')")
                .params(matching, type).update();
        var json = new tools.jackson.databind.json.JsonMapper();
        String token = driver.accessToken();

        var results = json.readTree(responseBody("/api/stations?keyword=" + keyword, token)).path("data").path("content");
        assertEquals(List.of(matching.toString()), results.valueStream().map(row -> row.path("id").asText()).toList());
        assertFalse(results.valueStream().anyMatch(row -> unrelated.toString().equals(row.path("id").asText())));
        var detail = json.readTree(responseBody("/api/stations/" + matching, token)).path("data");
        assertEquals(matching.toString(), detail.path("station").path("id").asText());
        assertEquals(keyword, detail.path("station").path("name").asText());
        assertEquals("Fixture", detail.path("station").path("address").asText());
        assertEquals(3500, detail.path("station").path("price_per_kwh").asInt());
        var connector = detail.path("connectors").get(0);
        assertEquals("SEARCH-01", connector.path("code").asText());
        assertEquals(60, connector.path("power_kw").asInt());
    }

    @Test
    void driverAddsFavoriteOnceAndOtherDriversCannotSeeIt() throws Exception {
        var driver = fixtureSession("driver");
        var other = fixtureSession("driver");
        UUID stationId = station(fixtureSession("operator").user().id());
        String collection = "/api/v1/favorites";
        String resource = collection + "/" + stationId;
        var json = new tools.jackson.databind.json.JsonMapper();

        assertEquals(204, request(resource, "PUT", "", driver.accessToken()));
        assertEquals(204, request(resource, "PUT", "", driver.accessToken()));
        var favorites = json.readTree(responseBody(collection, driver.accessToken())).path("data");
        assertEquals(List.of(stationId.toString()), favorites.valueStream().map(row -> row.path("id").asText()).toList());
        assertEquals(0, json.readTree(responseBody(collection, other.accessToken())).path("data").size());
    }

    @Test
    void operatorCannotAddDuplicateConnectorCodeToSameStation() throws Exception {
        var operator = fixtureSession("operator");
        jdbc.sql("insert into operator_profiles(user_id, access_type) values(?,'open_to_all')")
                .param(operator.user().id()).update();
        UUID stationId = station(operator.user().id());
        String body = """
                {"connector_type_id":"%s","power_kw":60,"code":"FIXTURE-01"}
                """.formatted(connectorType("DC"));
        String path = "/api/stations/" + stationId + "/connectors";

        assertEquals(201, request(path, "POST", body, operator.accessToken()));
        assertEquals(409, request(path, "POST", body, operator.accessToken()));
        assertEquals(1L, jdbc.sql("select count(*) from connectors where station_id=? and code=?")
                .params(stationId, "FIXTURE-01").query(Long.class).single());
    }

    @Test
    void operatorInvitationAndPasswordRecovery() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        auth.invite(new Invitation("Fixture Operator", email));
        String code = capturedCode();
        auth.reset(new Reset(email, code, "fixture-password-one"));
        AuthSessionResponse session = auth.login(new Login(email, "fixture-password-one", "web"));
        assertEquals("operator", session.user().role());
        assertEquals(403, request("/api/admin/membership/config", "PATCH", "{\"vip_price_vnd\":10000}", session.accessToken()));
        assertEquals(403, get("/api/membership/me", session.accessToken()));
        assertBusinessCode("error.invalid-otp", () -> auth.reset(new Reset(email, code, "fixture-password-two")));
        UUID another = jdbc.sql("insert into users(name,email,password_hash,role) values(?,?,?,?) returning id")
                .params("Other", UUID.randomUUID() + "@example.test", "fixture-only", "operator").query(UUID.class).single();
        String createStation = """
                {"station":{"name":"Fixture","address":"Fixture","lat":0,"lng":0,"price_per_kwh":3500.25}}
                """;
        assertEquals(201, request("/api/stations", "POST", createStation, session.accessToken()));
        UUID owned = jdbc.sql("select id from stations where operator_id=?")
                .param(session.user().id()).query(UUID.class).single();
        assertEquals(new java.math.BigDecimal("3500.25"), stationPrice(owned));
        UUID other = station(another);
        assertEquals(200, get("/api/stations/" + owned, session.accessToken()));
        assertEquals(404, get("/api/stations/" + other, session.accessToken()));
        assertEquals(404, request("/api/stations/" + other, "DELETE", "", session.accessToken()));
        UUID type = jdbc.sql("insert into connector_types(code,name,current_type) values(?,?,'DC') returning id")
                .params(UUID.randomUUID().toString().substring(0, 12), "Fixture DC").query(UUID.class).single();
        UUID connector = jdbc.sql("insert into connectors(station_id,connector_type_id) values(?,?) returning id")
                .params(other, type).query(UUID.class).single();
        UUID image = jdbc.sql("insert into station_images(station_id,url) values(?,?) returning id")
                .params(other, "https://example.test/image.png").query(UUID.class).single();
        String connectorBody = "{\"connector_type_id\":\"" + type + "\"}";
        assertEquals(404, request("/api/connectors/" + connector, "PUT", connectorBody, session.accessToken()));
        assertEquals(404, request("/api/connectors/" + connector, "DELETE", "", session.accessToken()));
        assertEquals(404, request("/api/stations/" + other + "/images/" + image, "DELETE", "", session.accessToken()));
        String replacement = """
                {"operator_id":"%s","name":"Fixture","address":"Fixture","lat":0,"lng":0}
                """.formatted(another);
        assertEquals(404, request("/api/stations/" + other, "PUT", replacement, session.accessToken()));
        assertEquals(403, request("/api/stations/" + owned, "PUT", replacement, session.accessToken()));
        assertEquals(200, request("/api/stations/" + owned, "PUT",
                """
                {"name":"Renamed","address":"Fixture","lat":0,"lng":0,"price_per_kwh":0}
                """, session.accessToken()));
        assertEquals(new java.math.BigDecimal("0.00"), stationPrice(owned));
        assertEquals(204, request("/api/stations/" + owned, "DELETE", "", session.accessToken()));
        jdbc.sql("update users set status='banned' where id=?").param(session.user().id()).update();
        assertEquals(401, get("/api/auth/me", session.accessToken()));
        assertBusinessCode("error.invalid-session", () -> auth.refresh(new Refresh(session.refreshToken(), "web")));
    }

    @Test
    void upgradesV6WithoutDroppingExistingCatalogLinksAndBackfillsVehicleName() {
        String schema = "upgrade_" + UUID.randomUUID().toString().replace("-", "");
        jdbc.sql("create schema " + schema).update();
        var isolated = new org.springframework.jdbc.datasource.DriverManagerDataSource(jdbcUrl, jdbcUser, jdbcPassword);
        var connectionProperties = new java.util.Properties();
        connectionProperties.setProperty("currentSchema", schema);
        isolated.setConnectionProperties(connectionProperties);
        try {
            org.flywaydb.core.Flyway.configure().dataSource(isolated).schemas(schema).target("6").load().migrate();
            UUID brand = jdbc.sql("insert into " + schema + ".brands(name) values('Existing') returning id")
                    .query(UUID.class).single();
            UUID model = jdbc.sql("insert into " + schema + ".vehicles_infor(brand_id,model,battery_kwh,range_nedc_km) "
                    + "values(?,'Existing Model',40,200) returning id").param(brand).query(UUID.class).single();
            UUID driver = jdbc.sql("insert into " + schema + ".users(name,email,password_hash,role) "
                    + "values('Driver','driver@example.test','fixture-only','driver') returning id").query(UUID.class).single();
            UUID vehicle = jdbc.sql("insert into " + schema + ".user_vehicles(user_id,vehicle_info_id) values(?,?) returning id")
                    .params(driver, model).query(UUID.class).single();

            jdbc.sql("update " + schema + ".users set created_at=now()-interval '45 days' where id=?")
                    .param(driver).update();
            org.flywaydb.core.Flyway.configure().dataSource(isolated).schemas(schema).load().migrate();
            assertEquals(1L, jdbc.sql("select count(*) from " + schema + ".driver_memberships m join "
                    + schema + ".users u on u.id=m.user_id where m.user_id=? and m.free_remaining=30 "
                    + "and m.vip_remaining=0 and m.next_reset_at=u.created_at+interval '1440 hours'")
                    .param(driver).query(Long.class).single());
            assertEquals(6L, jdbc.sql("select count(*) from pg_tables where schemaname=? "
                    + "and tablename in ('vehicle_connector_types', 'trips', 'route_plans', 'route_stops', "
                    + "'ai_conversations', 'ai_messages')")
                    .param(schema).query(Long.class).single());
            assertEquals(1L, jdbc.sql("select count(*) from " + schema + ".vehicles_infor where id=? "
                    + "and consumption_kwh_per_km is null and ac_max_power_kw is null and dc_max_power_kw is null")
                    .param(model).query(Long.class).single());
            assertEquals(0L, jdbc.sql("select count(*) from pg_tables where schemaname=? "
                    + "and tablename in ('vouchers', 'user_vouchers')").param(schema).query(Long.class).single());
            assertEquals(1L, jdbc.sql("select count(*) from " + schema + ".brands where id=? and created_by_user_id is null")
                    .param(brand).query(Long.class).single());
            assertEquals(1L, jdbc.sql("select count(*) from " + schema
                    + ".vehicles_infor where id=? and brand_id=? and created_by_user_id is null")
                    .params(model, brand).query(Long.class).single());
            assertEquals(1L, jdbc.sql("select count(*) from " + schema + ".user_vehicles where id=? and user_id=? and vehicle_info_id=?")
                    .params(vehicle, driver, model).query(Long.class).single());
            assertEquals("Existing Model", jdbc.sql("select name from " + schema + ".user_vehicles where id=?")
                    .param(vehicle).query(String.class).single());
            assertEquals("user_vehicles", jdbc.sql("select relname from pg_class "
                    + "where oid=to_regclass('public.user_vehicles')").query(String.class).single());
        } finally {
            jdbc.sql("drop schema if exists " + schema + " cascade").update();
        }
    }

    @Test
    void catalogOwnershipAndDriverVehicleIsolation() throws Exception {
        AuthSessionResponse operator = fixtureSession("operator");
        AuthSessionResponse other = fixtureSession("operator");
        AuthSessionResponse driver = fixtureSession("driver");
        AuthSessionResponse otherDriver = fixtureSession("driver");
        AuthSessionResponse admin = fixtureSession("admin");
        String ownerToken = operator.accessToken();
        String name = "Fixture " + UUID.randomUUID();
        String brandBody = "{\"name\":\"" + name + "\"}";
        assertEquals(201, request("/api/brands", "POST", brandBody, ownerToken));
        UUID brandId = jdbc.sql("select id from brands where name=?").param(name).query(UUID.class).single();
        String brand = "/api/brands/" + brandId;
        assertEquals(403, request(brand, "PUT", brandBody, other.accessToken()));
        assertEquals(403, request(brand, "DELETE", "", other.accessToken()));
        assertEquals(200, request(brand, "PUT", brandBody, ownerToken));
        assertEquals(200, request(brand, "PUT", brandBody, admin.accessToken()));

        String catalog = "/api/vehicles-infor";
        String modelBody = """
                {"brand_id":"%s","model":"Fixture Model","battery_kwh":45,"range_nedc_km":300}
                """.formatted(brandId);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> request(catalog, "POST", modelBody, ownerToken));
            var second = executor.submit(() -> request(catalog, "POST", modelBody, ownerToken));
            assertEquals(java.util.Set.of(201, 409), java.util.Set.of(first.get(), second.get()));
        }
        assertEquals(409, request(catalog, "POST", modelBody, other.accessToken()));
        assertEquals(403, request(catalog, "POST", modelBody, driver.accessToken()));
        UUID modelId = jdbc.sql("select id from vehicles_infor where brand_id=?")
                .param(brandId).query(UUID.class).single();
        String model = catalog + "/" + modelId;
        assertEquals(200, get(model, other.accessToken()));
        assertEquals(403, request(model, "PUT", modelBody, other.accessToken()));
        assertEquals(200, request(model, "PUT", modelBody, admin.accessToken()));
        assertEquals(409, request(brand, "DELETE", "", ownerToken));

        String garage = "/api/user-vehicles";
        String vehicleBody = "{\"vehicle_info_id\":\"" + modelId + "\"}";
        assertEquals(403, get(garage, ownerToken));
        assertEquals(201, request(garage, "POST", vehicleBody, driver.accessToken()));
        UUID vehicleId = jdbc.sql("select id from user_vehicles where user_id=?")
                .param(driver.user().id()).query(UUID.class).single();
        String vehicle = garage + "/" + vehicleId;
        assertEquals("Fixture Model", vehicleName(vehicleId));
        assertEquals(200, get(vehicle, driver.accessToken()));
        String customName = "Xe thu nhat";
        String rename = """
                {"vehicle_info_id":"%s","name":"  %s  "}
                """.formatted(modelId, customName);
        assertEquals(200, request(vehicle, "PUT", rename, driver.accessToken()));
        assertEquals(customName, vehicleName(vehicleId));
        assertEquals(200, request(vehicle, "PUT", vehicleBody, driver.accessToken()));
        assertEquals(customName, vehicleName(vehicleId));
        String resetName = """
                {"vehicle_info_id":"%s","name":"  "}
                """.formatted(modelId);
        assertEquals(200, request(vehicle, "PUT", resetName, driver.accessToken()));
        assertEquals("Fixture Model", vehicleName(vehicleId));
        assertEquals(404, get(vehicle, otherDriver.accessToken()));
        assertEquals(404, request(vehicle, "PUT", vehicleBody, otherDriver.accessToken()));
        assertEquals(404, request(vehicle, "DELETE", "", otherDriver.accessToken()));
        assertEquals(409, request(model, "DELETE", "", ownerToken));
        assertEquals(204, request(vehicle, "DELETE", "", driver.accessToken()));
        assertEquals(204, request(model, "DELETE", "", ownerToken));
    }

    @Test
    void technicalSpecificationsAndConnectorAssociations() throws Exception {
        AuthSessionResponse operator = fixtureSession("operator");
        String token = operator.accessToken();
        AuthSessionResponse driver = fixtureSession("driver");
        UUID brand = jdbc.sql("insert into brands(name) values(?) returning id")
                .param("Technical Fixture " + UUID.randomUUID()).query(UUID.class).single();
        UUID ac = connectorType("AC");
        UUID dc = connectorType("DC");
        String catalog = "/api/vehicles-infor";
        String base = """
                {"brand_id":"%s","model":"Spec Fixture","battery_kwh":55,"range_nedc_km":300
                """.formatted(brand).stripTrailing();
        String specs = ",\"consumption_kwh_per_km\":0.155,\"ac_max_power_kw\":7.40,\"dc_max_power_kw\":100.25";
        String connectors = ",\"connector_type_ids\":[\"%s\",\"%s\"]".formatted(ac, dc);
        assertEquals(400, request(catalog, "POST", base + ",\"ac_max_power_kw\":0}", token));
        assertEquals(400, request(catalog, "POST", base + ",\"consumption_kwh_per_km\":0.1551}", token));
        assertEquals(400, request(catalog, "POST", base + ",\"dc_max_power_kw\":10000}", token));
        assertEquals(400, request(catalog, "POST", base + ",\"connector_type_ids\":[\"" + UUID.randomUUID() + "\"]}", token));
        assertEquals(400, request(catalog, "POST", base + ",\"connector_type_ids\":[\"%s\",\"%s\"]}".formatted(ac, ac), token));
        assertEquals(201, request(catalog, "POST", base + specs + connectors + "}", token));

        UUID modelId = jdbc.sql("select id from vehicles_infor where brand_id=?").param(brand).query(UUID.class).single();
        String model = catalog + "/" + modelId;
        assertEquals(2L, associationCount(modelId));
        assertTrue(responseBody(catalog + "?brandId=" + brand, token).contains(dc.toString()));
        String detail = responseBody(model, token);
        assertTrue(detail.contains(ac.toString()) && detail.contains("\"consumption_kwh_per_km\":0.155"));
        assertEquals(403, request(model, "PUT", base + specs + "}", driver.accessToken()));
        assertEquals(201, request("/api/user-vehicles", "POST",
                "{\"vehicle_info_id\":\"" + modelId + "\"}", driver.accessToken()));
        assertTrue(responseBody("/api/vehicle-options", driver.accessToken()).contains(dc.toString()));
        assertTrue(responseBody("/api/user-vehicles", driver.accessToken()).contains(ac.toString()));

        jdbc.sql("update connector_types set is_active=false where id=?").param(dc).update();
        assertEquals(200, request(model, "PUT", base + specs + connectors + "}", token));
        assertTrue(responseBody(model, token).contains("\"is_active\":false"));
        assertEquals(200, request(model, "PUT", base + ",\"dc_max_power_kw\":101.50}", token));
        assertEquals(2L, associationCount(modelId));
        assertTrue(responseBody(model, token).contains("\"dc_max_power_kw\":101.50"));
        assertEquals(200, request(model, "PUT", base + ",\"connector_type_ids\":[]}", token));
        assertEquals(0L, associationCount(modelId));
        assertEquals(400, request(model, "PUT", base + connectors + "}", token));
        String assignAc = base + ",\"connector_type_ids\":[\"" + ac + "\"]}";
        assertEquals(200, request(model, "PUT", assignAc, token));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () ->
                jdbc.sql("insert into vehicle_connector_types(vehicle_id,connector_type_id) values(?,?)")
                        .params(modelId, ac).update());
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () ->
                jdbc.sql("insert into vehicle_connector_types(vehicle_id,connector_type_id) values(?,?)")
                        .params(modelId, UUID.randomUUID()).update());
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () ->
                jdbc.sql("update vehicles_infor set ac_max_power_kw=-1 where id=?").param(modelId).update());
        UUID personalId = jdbc.sql("select id from user_vehicles where vehicle_info_id=?").param(modelId).query(UUID.class).single();
        assertEquals(204, request("/api/user-vehicles/" + personalId, "DELETE", "", driver.accessToken()));
        assertEquals(204, request(model, "DELETE", "", token));
        assertEquals(0L, associationCount(modelId));
        assertEquals(2L, jdbc.sql("select count(*) from connector_types where id in (?,?)")
                .params(ac, dc).query(Long.class).single());
    }

    @Test
    void draftsRecommendWithoutWritesAndOnlySaveTheConfirmedPlan() throws Exception {
        var driver = fixtureSession("driver");
        var other = fixtureSession("driver");
        var operator = fixtureSession("operator");
        UUID brand = jdbc.sql("insert into brands(name) values(?) returning id")
                .param("Journey " + UUID.randomUUID()).query(UUID.class).single();
        UUID model = jdbc.sql("""
                insert into vehicles_infor(brand_id,model,battery_kwh,range_nedc_km,dc_max_power_kw)
                values(?,'Journey',60,400,80) returning id
                """).param(brand).query(UUID.class).single();
        UUID vehicle = jdbc.sql("insert into user_vehicles(user_id,vehicle_info_id,name) values(?,?,'Journey') returning id")
                .params(driver.user().id(), model).query(UUID.class).single();
        UUID type = connectorType("DC");
        jdbc.sql("insert into vehicle_connector_types values(?,?)").params(model,type).update();
        UUID stationId = jdbc.sql("""
                insert into stations(operator_id,name,address,lat,lng,access_type,price_per_kwh)
                values(?,'Journey','Location',10,106.05,'open_to_all',4000) returning id
                """).param(operator.user().id()).query(UUID.class).single();
        UUID connector = jdbc.sql("insert into connectors(station_id,connector_type_id,power_kw) values(?,?,100) returning id")
                .params(stationId,type).query(UUID.class).single();
        var origin = new Point(10,106);
        var stop = new Point(10,106.05);
        var destination = new Point(10,108);
        when(vietMap.routeTimeout()).thenReturn(java.time.Duration.ofSeconds(5));
        when(vietMap.route(origin,destination)).thenReturn(new Route(220,180,List.of(origin,destination)));
        when(vietMap.route(origin,new Point(10,109))).thenThrow(new CustomBusinessException(
                "error.suggestion-map-invalid", org.springframework.http.HttpStatus.BAD_GATEWAY));
        when(vietMap.route(origin,stop)).thenReturn(new Route(70,50,List.of(origin,stop)));
        when(vietMap.route(stop,destination)).thenReturn(new Route(170,130,List.of(stop,destination)));
        when(vietMap.matrix(eq(origin),isNull(),eq(List.of(stop)))).thenReturn(
                new Matrix(List.of(new DirectionalLegs(new Leg(70,50),null)),1));
        when(vietMap.matrix(eq(origin),eq(destination),anyList())).thenReturn(
                new Matrix(List.of(new DirectionalLegs(new Leg(70,50),new Leg(170,130))),2));
        String token = driver.accessToken();
        String url = "/api/v1/suggestions/stations";
        String body = """
                {"user_vehicle_id":"%s","origin":{"latitude":10,"longitude":106},
                 "destination":{"latitude":10,"longitude":108},"initial_soc":0.95}
                """.formatted(vehicle);
        assertEquals(404, request(url,"POST",body,other.accessToken()));
        assertEquals(400, request(url,"POST",body.replace("0.95","1.1"),token));
        assertEquals(502, request(url,"POST",body.replace("108","109"),token));
        assertEquals(30, jdbc.sql("select free_remaining from driver_memberships where user_id=?")
                .param(driver.user().id()).query(Integer.class).single());
        jdbc.sql("update driver_memberships set free_remaining=0 where user_id=?").param(driver.user().id()).update();
        assertEquals(429, request(url, "POST", body, token));
        verify(vietMap, never()).route(origin, destination);
        jdbc.sql("update driver_memberships set free_remaining=30 where user_id=?").param(driver.user().id()).update();
        var nearby = postData(url,body.replace("{\"latitude\":10,\"longitude\":108}","null"),token,200);
        assertEquals("NEARBY",nearby.path("result").path("mode").asText());
        String routeBody = """
                {"suggestion_id":"%s","station_id":"%s"}
                """.formatted(nearby.path("suggestion_id").asText(), stationId);
        assertEquals(403, request(url + "/route", "POST", routeBody, operator.accessToken()));
        assertEquals(404, request(url + "/route", "POST", routeBody, other.accessToken()));
        assertEquals(400, request(url + "/route", "POST", routeBody.replace("}", ",\"latitude\":10}"), token));
        var routePreview = postData(url + "/route", routeBody, token, 200);
        assertEquals("ORIGIN_TO_STATION", routePreview.path("segment").asText());
        assertEquals(70, routePreview.path("distance_km").asDouble());
        assertTrue(routePreview.path("energy_feasible").asBoolean());
        assertEquals(29, jdbc.sql("select free_remaining from driver_memberships where user_id=?")
                .param(driver.user().id()).query(Integer.class).single());
        var direct = postData(url,body,token,200);
        for (int radius : List.of(5, 10, 15, 20)) {
            assertEquals(200,request(url,"POST",body.replace("0.95","0.95,\"search_radius_km\":" + radius),token));
        }
        for (String radius : List.of("0", "7", "10.5", "25")) {
            assertEquals(400,request(url,"POST",body.replace("0.95","0.95,\"search_radius_km\":" + radius),token));
        }
        var custom = postData(url,body.replace("0.95","0.60,\"reserve_soc\":0.20"),token,200);
        assertEquals(0.20,custom.path("result").path("trip_summary").path("reserve_soc").asDouble(),0.0001);
        assertEquals(0.10,direct.path("result").path("trip_summary").path("reserve_soc").asDouble(),0.0001);
        assertEquals(0L, savedTripsFor(driver.user().id()));
        String previewBody = """
                {"suggestion_id":"%s","source":"suggested","stops":[]}
                """.formatted(direct.path("suggestion_id").asText());
        var directPlan = postData("/api/v1/trips/preview",previewBody,token,200);
        String directSave = "{\"plan_id\":\"" + directPlan.path("plan_id").asText() + "\"}";
        assertEquals(404,request("/api/v1/trips","POST",directSave,other.accessToken()));
        assertEquals(400,request("/api/v1/trips","POST",directSave.replace("}",",\"cost_vnd\":1}"),token));
        assertEquals(0L,savedTripsFor(driver.user().id()));
        assertEquals(422,request("/api/v1/trips","POST",directSave,token));

        jdbc.sql("update connectors set status='occupied' where id=?").param(connector).update();
        var excluded = new java.util.ArrayList<UUID>();
        UUID incompatible = connectorType("DC");
        for (var state : List.of("maintenance", "out_of_service", "available")) {
            excluded.add(jdbc.sql("insert into connectors(station_id,connector_type_id,power_kw,status) values(?,?,250,?) returning id")
                    .params(stationId, state.equals("available") ? incompatible : type, state).query(UUID.class).single());
        }
        var suggested = postData(url,body.replace("0.95","0.40,\"search_radius_km\":15"),token,200);
        assertEquals("SINGLE_STOP_POSSIBLE",suggested.path("result").path("mode").asText());
        var recommendation = suggested.path("result").path("stations").get(0);
        assertEquals(connector.toString(), recommendation.path("recommended_connector").path("id").asText());
        assertEquals("occupied", recommendation.path("recommended_connector").path("status").asText());
        assertEquals(80., recommendation.path("effective_charging_power_kw").asDouble());
        String singlePreview = """
                {"suggestion_id":"%s","source":"suggested","stops":[{"station_id":"%s","connector_id":"%s"}]}
                """.formatted(suggested.path("suggestion_id").asText(),stationId,connector);
        var single = postData("/api/v1/trips/preview",singlePreview,token,200);
        assertEquals(connector.toString(), single.path("stops").get(0).path("connector_id").asText());
        assertEquals(80., single.path("stops").get(0).path("power_kw").asDouble());
        String singleSave = "{\"plan_id\":\"" + single.path("plan_id").asText() + "\"}";
        assertEquals(422,request("/api/v1/trips","POST",singleSave,token));
        assertEquals(422,request("/api/v1/trips/preview","POST",singlePreview.replace("suggested","manual"),token));
        assertEquals(0L,savedTripsFor(driver.user().id()));

        UUID laterStation = jdbc.sql("""
                insert into stations(operator_id,name,address,lat,lng,access_type,price_per_kwh)
                values(?,'Journey later','Location',10,107,'open_to_all',4000) returning id
                """).param(operator.user().id()).query(UUID.class).single();
        UUID laterConnector = jdbc.sql("insert into connectors(station_id,connector_type_id,power_kw) values(?,?,100) returning id")
                .params(laterStation,type).query(UUID.class).single();
        var later = new Point(10,107);
        when(vietMap.route(origin,destination)).thenReturn(new Route(420,370,List.of(origin,destination)));
        when(vietMap.route(stop,later)).thenReturn(new Route(170,150,List.of(stop,later)));
        when(vietMap.route(later,destination)).thenReturn(new Route(180,170,List.of(later,destination)));
        String multiBody = body.replace("0.95","0.40,\"search_radius_km\":15");
        var multi = postData(url,multiBody,token,200);
        assertEquals("MULTI_STOP_REQUIRED",multi.path("result").path("mode").asText());
        var corridor = multi.path("result").path("corridor_stations").valueStream()
                .filter(item -> stationId.toString().equals(item.path("station_id").asText())).findFirst().orElseThrow();
        assertEquals(1, corridor.path("compatible_connector_count").asInt());
        assertEquals(0, corridor.path("available_compatible_connector_count").asInt());
        assertEquals("occupied", corridor.path("compatible_connectors").get(0).path("status").asText());
        String manualPreview = """
                {"suggestion_id":"%s","source":"manual","stops":[{"station_id":"%s","connector_id":"%s"},
                    {"station_id":"%s","connector_id":"%s"}]}
                """.formatted(multi.path("suggestion_id").asText(),stationId,connector,laterStation,laterConnector);
        String progressUrl = "/api/v1/trips/progress";
        UUID slowerConnector = jdbc.sql("""
                insert into connectors(station_id,connector_type_id,power_kw,status)
                values(?,?,40,'available') returning id
                """).params(stationId, type).query(UUID.class).single();
        String firstStop = """
                {"suggestion_id":"%s","source":"manual","stops":[{"station_id":"%s"}]}
                """.formatted(multi.path("suggestion_id").asText(), stationId);
        assertEquals(404, request(progressUrl, "POST", firstStop, other.accessToken()));
        when(vietMap.route(stop, destination)).thenReturn(new Route(300, 250, List.of(stop, destination)));
        var firstProgress = postData(progressUrl, firstStop, token, 200);
        assertEquals(1, firstProgress.path("stops").size());
        assertEquals(connector.toString(), firstProgress.path("stops").get(0).path("connector_id").asText());
        String override = firstStop.replace(stationId + "\"", stationId + "\",\"connector_id\":\"" + slowerConnector + "\"");
        for (UUID invalid : excluded) {
            assertEquals(422, request(progressUrl, "POST", override.replace(slowerConnector.toString(), invalid.toString()), token));
        }
        assertEquals(422, request(progressUrl, "POST", override.replace(slowerConnector.toString(), laterConnector.toString()), token));
        var explicitOccupied = postData(progressUrl, override.replace(slowerConnector.toString(), connector.toString()), token, 200);
        assertEquals(connector.toString(), explicitOccupied.path("stops").get(0).path("connector_id").asText());
        var selectedProgress = postData(progressUrl, override, token, 200);
        assertEquals(slowerConnector.toString(), selectedProgress.path("stops").get(0).path("connector_id").asText());
        assertTrue(firstProgress.path("preview").isNull());
        assertTrue(firstProgress.path("blocked_station").isNull());
        assertEquals(2, firstProgress.path("beyond_reserve").size());
        assertEquals(firstProgress.path("reachable").get(firstProgress.path("reachable").size() - 1),
                firstProgress.path("beyond_reserve").get(0));
        when(vietMap.route(origin, stop)).thenReturn(new Route(150, 110, List.of(origin, stop)));
        // Simulate a different road response in a fresh session. The original session keeps its verified leg.
        assertTrue(postData(progressUrl, firstStop, token, 200).path("blocked_station").isNull());
        String sessionId = multi.path("suggestion_id").asText();
        String blockedId = postData(url, multiBody, token, 200).path("suggestion_id").asText();
        var blocked = postData(progressUrl, firstStop.replace(sessionId, blockedId), token, 200);
        assertFalse(blocked.path("blocked_station").asText("").isBlank());
        assertEquals(0, blocked.path("stops").size());
        assertTrue(blocked.path("preview").isNull());
        when(vietMap.route(origin, stop)).thenReturn(new Route(70, 50, List.of(origin, stop)));
        var completed = postData(progressUrl, manualPreview, token, 200);
        assertEquals(2, completed.path("stops").size());
        assertEquals(0, completed.path("beyond_reserve").size());
        assertFalse(completed.path("preview").path("plan_id").asText("").isBlank());
        assertEquals(0L, savedTripsFor(driver.user().id()));
        assertEquals(404,request("/api/v1/trips/preview","POST",manualPreview,other.accessToken()));
        when(vietMap.route(later,destination)).thenReturn(new Route(300,250,List.of(later,destination)));
        String longerId = postData(url, multiBody, token, 200).path("suggestion_id").asText();
        assertEquals(422,request("/api/v1/trips/preview","POST",manualPreview.replace(sessionId, longerId),token));
        when(vietMap.route(later,destination)).thenReturn(new Route(180,170,List.of(later,destination)));
        var chargingPlan = postData("/api/v1/trips/preview",manualPreview,token,200);
        String chargingSave = "{\"plan_id\":\"" + chargingPlan.path("plan_id").asText() + "\"}";
        assertEquals(404,request("/api/v1/trips","POST",chargingSave,other.accessToken()));
        jdbc.sql("alter table route_stops add constraint fixture_reject_stop check (connector_id <> '" + connector + "')").update();
        try {
            assertEquals(409,request("/api/v1/trips","POST",chargingSave,token));
            assertEquals(0L,savedTripsFor(driver.user().id()));
            assertEquals(0L,jdbc.sql("select count(*) from route_plans where id=?")
                    .param(UUID.fromString(chargingPlan.path("plan_id").asText())).query(Long.class).single());
        } finally {
            jdbc.sql("alter table route_stops drop constraint fixture_reject_stop").update();
        }
        var charged = postData("/api/v1/trips",chargingSave,token,201);
        assertEquals(15.0, savedRadius(charged));
        UUID savedPlan = UUID.fromString(charged.path("route_plan_id").asText());
        assertEquals(chargingPlan.path("plan_id").asText(), savedPlan.toString());
        var totals = jdbc.sql("""
                select total_distance_km as distance_km, total_drive_time_min as driving_minutes,
                       total_charge_time_min as charging_minutes, total_time_min as estimated_minutes,
                       total_energy_kwh as energy_kwh, total_cost_vnd as cost_vnd
                from route_plans where id=? and trip_id=?
                """).params(savedPlan, UUID.fromString(charged.path("trip_id").asText())).query().singleRow();
        totals.forEach((field,value) -> assertEquals(chargingPlan.required(field).asDouble(),
                ((Number)value).doubleValue(), .005001, field));
        var rows = jdbc.sql("""
                select station_id, connector_id, soc_on_arrival as arrival_soc, soc_on_departure as departure_soc,
                       distance_from_prev_km as distance_km, time_from_prev_min as driving_minutes,
                       energy_charged_kwh as energy_kwh, charge_power_kw as power_kw,
                       charge_time_min as charging_minutes, cost_vnd
                from route_stops where route_plan_id=? order by sequence
                """).param(savedPlan).query().listOfRows();
        assertEquals(chargingPlan.required("stops").size(), rows.size());
        for (int i = 0; i < rows.size(); i++) {
            var expected = chargingPlan.path("stops").get(i);
            rows.get(i).forEach((field,value) -> {
                if (field.endsWith("_id")) assertEquals(expected.required(field).asText(),value.toString());
                else assertEquals(expected.required(field).asDouble(), ((Number)value).doubleValue(),
                        field.endsWith("_soc") ? .00005001 : .005001, field);
            });
        }
        var listRequest = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/saved-trips"))
                .header("Authorization", "Bearer " + token).GET().build();
        try (var client = HttpClient.newHttpClient()) {
            var list = client.send(listRequest, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, list.statusCode());
            var first = new tools.jackson.databind.json.JsonMapper().readTree(list.body()).required("data").get(0);
            assertEquals(charged.path("trip_id").asText(), first.required("id").asText());
            assertTrue(first.hasNonNull("created_at"));
        }
        assertEquals(connector, jdbc.sql("select connector_id from route_stops where route_plan_id=? order by sequence limit 1")
                .param(UUID.fromString(charged.path("route_plan_id").asText())).query(UUID.class).single());
        assertEquals("occupied", jdbc.sql("select status from connectors where id=?").param(connector).query(String.class).single());
        assertEquals(charged.path("trip_id").asText(),postData("/api/v1/trips",chargingSave,token,201).path("trip_id").asText());
        assertEquals(List.of(stationId, laterStation),jdbc.sql("select station_id from route_stops where route_plan_id=? order by sequence")
                .param(UUID.fromString(charged.path("route_plan_id").asText())).query(UUID.class).list());
        assertEquals(1L,savedTripsFor(driver.user().id()));
        jdbc.sql("update trips set search_radius_km=12.5 where id=?")
                .param(UUID.fromString(charged.path("trip_id").asText())).update();
        assertEquals(200, request("/api/v1/trips/" + charged.path("trip_id").asText() + "/suggest-stations",
                "POST", "", token));
    }

    private long savedTripsFor(UUID driver) {
        return jdbc.sql("select count(*) from trips where user_id=?").param(driver).query(Long.class).single();
    }

    private double savedRadius(tools.jackson.databind.JsonNode saved) {
        return jdbc.sql("select search_radius_km from trips where id=?")
                .param(UUID.fromString(saved.path("trip_id").asText())).query(Double.class).single();
    }

    private tools.jackson.databind.JsonNode postData(String path, String body, String token, int status) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + token).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertEquals(status, response.statusCode(), response.body());
            return new tools.jackson.databind.json.JsonMapper().readTree(response.body()).path("data");
        }
    }

    @Test
    void driverCreatesFeedbackWithMediaWithoutImpersonatingAnotherDriver() throws Exception {
        AuthSessionResponse driver = fixtureSession("driver");
        AuthSessionResponse other = fixtureSession("driver");
        AuthSessionResponse operator = fixtureSession("operator");
        UUID stationId = station(operator.user().id());
        String path = "/api/stations/" + stationId;
        String token = driver.accessToken();
        String review = """
                {"rating":4,"media":[{"media_type":"image","url":"https://example.test/review.png"}]}
                """;
        String report = """
                {"issue_type":"broken","media":[{"media_type":"image","url":"https://example.test/report.png"}]}
                """;
        String spoof = "{\"driver_id\":\"" + other.user().id() + "\",";
        assertReviewStatus(path, token, false);
        assertEquals(403, get(path + "/reviews/me", operator.accessToken()));
        assertEquals(401, request(path + "/reviews", "POST", review, null));
        assertEquals(403, request(path + "/reviews", "POST", spoof + review.substring(1), token));
        assertEquals(403, request(path + "/reports", "POST", spoof + report.substring(1), token));
        assertEquals(201, request(path + "/reviews", "POST", review, token));
        assertReviewStatus(path, token, true);
        assertReviewStatus(path, other.accessToken(), false);
        assertEquals(201, request(path + "/reports", "POST", report, token));
        assertEquals(200, get(path + "/reviews", token));
        assertEquals(409, request(path + "/reviews", "POST", review, token));
        assertEquals(403, get(path + "/reports", other.accessToken()));
        UUID reviewId = jdbc.sql("select id from reviews where station_id=? and driver_id=?")
                .params(stationId, driver.user().id()).query(UUID.class).single();
        UUID reportId = jdbc.sql("select id from station_reports where station_id=? and driver_id=?")
                .params(stationId, driver.user().id()).query(UUID.class).single();
        assertEquals(403, request("/api/reviews/" + reviewId, "DELETE", "", other.accessToken()));
        assertEquals("https://example.test/review.png", jdbc.sql("select url from review_media where review_id=?")
                .param(reviewId).query(String.class).single());
        assertEquals("https://example.test/report.png", jdbc.sql("select url from station_report_media where report_id=?")
                .param(reportId).query(String.class).single());
    }

    @Test
    void tripSuggestionChecksRoleOwnershipAndReadsCandidatesWithoutSavingRoutes() throws Exception {
        AuthSessionResponse driver = fixtureSession("driver");
        AuthSessionResponse other = fixtureSession("driver");
        AuthSessionResponse operator = fixtureSession("operator");
        UUID brand = jdbc.sql("insert into brands(name) values(?) returning id")
                .param("Route Fixture " + UUID.randomUUID()).query(UUID.class).single();
        UUID vehicle = jdbc.sql("""
                insert into vehicles_infor(brand_id,model,battery_kwh,range_nedc_km,dc_max_power_kw)
                values(?,'Route Fixture',60,400,80) returning id
                """).param(brand).query(UUID.class).single();
        UUID connector = connectorType("DC");
        jdbc.sql("insert into vehicle_connector_types values(?,?)").params(vehicle,connector).update();
        UUID station = jdbc.sql("""
                insert into stations(operator_id,name,address,lat,lng,access_type,price_per_kwh)
                values(?,'Route Fixture','Location',10,106.05,'open_to_all',4000) returning id
                """).param(operator.user().id()).query(UUID.class).single();
        jdbc.sql("""
                insert into connectors(station_id,connector_type_id,power_kw,status)
                values(?,?,100,'occupied'),(?,?,100,'maintenance')
                """).params(station,connector,station,connector).update();
        UUID trip = jdbc.sql("""
                insert into trips(user_id,vehicle_id,origin_lat,origin_lng,dest_lat,dest_lng,soc_start)
                values(?,?,10,106,10,108,0.4) returning id
                """).params(driver.user().id(),vehicle).query(UUID.class).single();
        String endpoint = "/api/v1/trips/" + trip + "/suggest-stations";
        Point a = new Point(10,106), b = new Point(10,108);
        when(vietMap.route(a,b)).thenReturn(new Route(260,180,List.of(a,b)));
        when(vietMap.matrix(a,b,List.of(new Point(10,106.05))))
                .thenReturn(new Matrix(List.of(new DirectionalLegs(new Leg(75,50),new Leg(190,130))),2));

        assertEquals(401,request(endpoint,"POST","",null));
        assertEquals(403,request(endpoint,"POST","",operator.accessToken()));
        assertEquals(404,request(endpoint,"POST","",other.accessToken()));
        assertEquals(400,request(endpoint + "?topK=21","POST","",driver.accessToken()));
        verifyNoInteractions(vietMap);

        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + endpoint))
                .header("Authorization","Bearer " + driver.accessToken()).POST(HttpRequest.BodyPublishers.noBody()).build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(req,HttpResponse.BodyHandlers.ofString());
            assertEquals(200,response.statusCode(),response.body());
            assertTrue(response.body().contains("SINGLE_STOP_POSSIBLE"),response.body());
            assertTrue(response.body().contains(station.toString()),response.body());
            assertTrue(response.body().contains("\"compatible_connector_count\":1"),response.body());
            assertTrue(response.body().contains("\"available_compatible_connector_count\":0"),response.body());
        }
        assertEquals(0L,jdbc.sql("select count(*) from route_plans where trip_id=?").param(trip).query(Long.class).single());
        assertEquals(0L,jdbc.sql("select count(*) from route_stops rs join route_plans rp on rs.route_plan_id=rp.id where rp.trip_id=?")
                .param(trip).query(Long.class).single());
        jdbc.sql("update trips set deleted_at=now() where id=?").param(trip).update();
        assertEquals(404,request(endpoint,"POST","",driver.accessToken()));
    }

    private UUID connectorType(String current) {
        return jdbc.sql("insert into connector_types(code,name,current_type) values(?,?,?) returning id")
                .params(UUID.randomUUID().toString().substring(0, 12), "Fixture " + current, current)
                .query(UUID.class).single();
    }

    @Test
    void viewportDiscoveryCombinesCatalogAccessStatusHoursAndPowerWithoutDuplicates() throws Exception {
        var operator = fixtureSession("operator").user().id();
        var driver = fixtureSession("driver").accessToken();
        jdbc.sql("""
                INSERT INTO operator_profiles(user_id, access_type) VALUES (?, 'open_to_specific')
                ON CONFLICT (user_id) DO UPDATE SET access_type=excluded.access_type
                """).param(operator).update();
        UUID vinfast = jdbc.sql("INSERT INTO brands(name) VALUES ('VinFast') RETURNING id").query(UUID.class).single();
        UUID other = jdbc.sql("INSERT INTO brands(name) VALUES ('Discovery EV') RETURNING id").query(UUID.class).single();
        UUID ac = connectorType("AC");
        UUID dc = connectorType("DC");
        UUID inactive = connectorType("DC");
        jdbc.sql("UPDATE connector_types SET is_active=false WHERE id=?").param(inactive).update();
        for (UUID brand : List.of(vinfast, other)) {
            UUID model = jdbc.sql("""
                    INSERT INTO vehicles_infor(brand_id,model,battery_kwh,range_nedc_km)
                    VALUES (?,'Discovery',40,300) RETURNING id
                    """).param(brand).query(UUID.class).single();
            jdbc.sql("INSERT INTO vehicle_connector_types(vehicle_id,connector_type_id) VALUES (?,?)")
                    .params(model, dc).update();
        }
        jdbc.sql("INSERT INTO operator_allowed_brands(operator_id,brand_id) VALUES (?,?)").params(operator, vinfast).update();
        UUID[] sites = new UUID[8];
        for (int i = 0; i < sites.length; i++) sites[i] = jdbc.sql("""
                INSERT INTO stations(operator_id,name,address,lat,lng,status,access_type,is_24_7,price_per_kwh)
                VALUES (?,'Viewport station','Fixture',?,105.8,?,'inherit',?,3900) RETURNING id
                """).params(operator, i == 7 ? 24.0 : 21.0, i == 3 ? "maintenance" : "open", i != 2)
                .query(UUID.class).single();
        int[] powers = {20, 60, 120, 180, 181, 19, 0, 250};
        for (int i = 0; i < sites.length; i++) jdbc.sql("""
                INSERT INTO connectors(station_id,connector_type_id,power_kw,status) VALUES (?,?,?,?)
                """).params(sites[i], dc, powers[i], i == 3 ? "maintenance" : "available").update();
        for (UUID port : List.of(ac, inactive)) jdbc.sql("""
                INSERT INTO connectors(station_id,connector_type_id,power_kw,status) VALUES (?,?,999,'available')
                """).params(sites[0], port).update();
        jdbc.sql("INSERT INTO connectors(station_id,connector_type_id,power_kw) VALUES (?,?,20)").params(sites[0], dc).update();
        String base = "/api/stations?operatorIds=" + operator + "&south=20.9&north=21.1&west=105.7&east=105.9&size=30";
        assertEquals(7, discovery(base, driver).size());
        assertEquals(6, discovery(base + "&vehicleCategories=VINFAST", driver).size());
        assertTrue(discovery(base + "&vehicleCategories=OTHER_EV", driver).isEmpty());
        jdbc.sql("INSERT INTO operator_allowed_brands(operator_id,brand_id) VALUES (?,?)").params(operator, other).update();
        assertEquals(6, discovery(base + "&vehicleCategories=VINFAST,OTHER_EV", driver).size());
        assertEquals(6, discovery(base + "&vehicleCategories=OTHER_EV", driver).size());
        assertEquals(List.of(sites[0]), discovery(base + "&powerCategories=AC", driver));
        assertEquals(Set.of(sites[0], sites[1]), Set.copyOf(discovery(base + "&powerCategories=DC_20_60", driver)));
        assertEquals(List.of(sites[2]), discovery(base + "&powerCategories=DC_60_120", driver));
        assertEquals(List.of(sites[3]), discovery(base + "&powerCategories=DC_120_180", driver));
        assertEquals(List.of(sites[4]), discovery(base + "&powerCategories=DC_ABOVE_180", driver));
        String combined = base + "&vehicleCategories=VINFAST&statuses=open,maintenance&alwaysOpen=true"
                + "&powerCategories=AC,DC_20_60,DC_60_120,DC_ABOVE_180";
        var matches = discovery(combined, driver);
        assertEquals(3, matches.size());
        assertEquals(Set.of(sites[0], sites[1], sites[4]), Set.copyOf(matches));
        var response = new tools.jackson.databind.json.JsonMapper().readTree(responseBody(base, driver));
        var rows = response.path("data").path("content");
        var maximum = rows.valueStream().filter(row -> sites[0].toString().equals(row.path("id").asText()))
                .findFirst().orElseThrow();
        assertEquals(999, maximum.path("max_power_kw").asInt());
        assertEquals(3900, maximum.path("price_per_kwh").asInt());
        assertTrue(rows.valueStream().filter(row -> sites[6].toString().equals(row.path("id").asText()))
                .findFirst().orElseThrow().path("max_power_kw").isNull());
        assertEquals(400, get("/api/stations?south=20", driver));
        assertTrue(responseBody("/api/stations?operatorId=" + operator, driver).contains(sites[7].toString()));
    }

    private List<UUID> discovery(String path, String token) throws Exception {
        return new tools.jackson.databind.json.JsonMapper().readTree(responseBody(path, token))
                .path("data").path("content").valueStream().map(row -> UUID.fromString(row.path("id").asText())).toList();
    }

    private long associationCount(UUID modelId) {
        return jdbc.sql("select count(*) from vehicle_connector_types where vehicle_id=?")
                .param(modelId).query(Long.class).single();
    }

    private String responseBody(String path, String token) throws Exception {
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + token).GET().build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(req, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode(), response.body());
            return response.body();
        }
    }

    @Test
    void adminPaymentApiReturnsDriverAndEmailStatusOnlyToAdmins() throws Exception {
        String admin = fixtureSession("admin").accessToken();
        assertEquals(400, request("/api/admin/membership/config", "PATCH", "{\"vip_price_vnd\":10000.5}", admin));
        assertEquals(200, request("/api/admin/membership/config", "PATCH", "{\"vip_price_vnd\":10000}", admin));
        var driver = fixtureSession("driver");
        String operator = fixtureSession("operator").accessToken();
        String path = "/api/admin/payments?status=PAID&page=0&size=100";
        UUID payment = jdbc.sql("""
                INSERT INTO payment_orders (user_id, amount_vnd, description, status, expires_at, paid_at,
                    fulfilled_at, confirmation_email_status, confirmation_email_sent_at)
                VALUES (?,10000,'VIPTEST','PAID',now()+interval '1 day',now(),now(),'SENT',now())
                RETURNING id
                """).param(driver.user().id()).query(UUID.class).single();
        var response = new tools.jackson.databind.json.JsonMapper().readTree(responseBody(path, admin));
        var row = response.path("data").path("content").valueStream()
                .filter(value -> payment.toString().equals(value.path("payment").path("payment_id").asText()))
                .findFirst().orElseThrow();
        assertEquals(driver.user().id().toString(), row.path("user_id").asText());
        assertEquals(driver.user().name(), row.path("driver_name").asText());
        assertEquals(driver.user().email(), row.path("driver_email").asText());
        assertEquals("SENT", row.path("confirmation_email_status").asText());
        assertTrue(row.path("confirmation_email_sent_at").isString());
        assertFalse(row.has("password_hash"));
        assertEquals(401, get(path, null));
        assertEquals(403, get(path, operator));
        assertEquals(403, get(path, driver.accessToken()));
    }

    @Test
    void blogWorkflowEnforcesOwnershipAndPublishedVisibility() throws Exception {
        String admin = fixtureSession("admin").accessToken();
        AuthSessionResponse author = fixtureSession("operator");
        AuthSessionResponse other = fixtureSession("operator");
        String operator = author.accessToken();
        String driver = fixtureSession("driver").accessToken();
        String management = "/api/blog-posts";
        String published = "/api/public/blog-posts";
        String content = """
                {"title":"Blog Fixture","content":"Post body","status":"%s"}
                """;
        assertEquals(200, get(published, null));
        assertEquals(401, get(management, null));
        assertEquals(403, get(management, driver));
        assertEquals(403, request(management, "POST", content.formatted("PUBLISHED"), operator));
        assertEquals(201, request(management, "POST", content.formatted("DRAFT"), operator));
        String post = management + "/" + jdbc.sql("select id from blog_posts where author_id=?")
                .param(author.user().id()).query(UUID.class).single();
        String publicPost = published + "/blog-fixture";
        assertEquals(404, get(publicPost, null));
        assertEquals(403, get(post, other.accessToken()));
        assertEquals(403, request(post, "DELETE", "", other.accessToken()));
        assertEquals(400, request(post + "/approve", "POST", "", admin));
        assertEquals(200, request(post + "/submit", "POST", "", operator));
        assertEquals(403, request(post, "PUT", content.formatted("PENDING_REVIEW"), operator));
        assertEquals(403, request(post + "/approve", "POST", "", operator));
        assertEquals(400, request(post + "/reject", "POST", "{\"rejectionReason\":\"  \"}", admin));
        assertEquals(200, request(post + "/reject", "POST", "{\"rejectionReason\":\"Revise\"}", admin));
        assertEquals(200, request(post + "/submit", "POST", "", operator));
        assertEquals(200, request(post + "/approve", "POST", "", admin));
        assertEquals(400, request(post + "/approve", "POST", "", admin));
        assertEquals(200, get(publicPost, null));
        assertEquals(200, request(post, "PUT", content.formatted("ARCHIVED"), admin));
        assertEquals(404, get(publicPost, null));
        assertEquals(204, request(post, "DELETE", "", admin));
        assertEquals(404, get(post, admin));

        assertEquals(201, request(management, "POST", content.formatted("PUBLISHED"), admin));
        assertEquals(200, get(published + "/blog-fixture-2", null));
    }

    private String vehicleName(UUID id) {
        return jdbc.sql("select name from user_vehicles where id=?").param(id).query(String.class).single();
    }

    private AuthSessionResponse fixtureSession(String role) {
        String password = "fixture-test-password";
        String email = role.equals("admin") ? "fixture-admin@example.test" : UUID.randomUUID() + "@example.test";
        if (role.equals("admin") && jdbc.sql("select count(*) from users where email=?").param(email).query(Long.class).single() > 0) {
            return auth.login(new Login(email, password, "web"));
        }
        String hash = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password);
        jdbc.sql("insert into users(name,email,password_hash,role,email_verified) values(?,?,?,?,true)")
                .params("Fixture " + role, email, hash, role).update();
        return auth.login(new Login(email, password, role.equals("driver") ? "mobile" : "web"));
    }

    @Test
    void expiredAndLockedOtpRequiresNewCode() {
        String email = UUID.randomUUID() + "@example.test";
        String password = "test-fixture-password";
        auth.register(new Registration("Expiry Fixture", email, password));
        String first = capturedCode();
        jdbc.sql("""
                update otp_verifications set expires_at=now()-interval '1 minute',created_at=now()-interval '2 minutes'
                where user_id=(select id from users where email=?)
                """).param(email).update();
        assertBusinessCode("error.invalid-otp", () -> auth.verify(new Verification(email, first)));

        clearInvocations(mail);
        auth.resend(email);
        String next = capturedCode();
        String wrong = next.equals("123456") ? "654321" : "123456";
        for (int index = 0; index < 5; index++) {
            assertBusinessCode("error.invalid-otp", () -> auth.verify(new Verification(email, wrong)));
        }
        assertBusinessCode("error.too-many-attempts", () -> auth.verify(new Verification(email, next)));
        auth.resend(email);
        verifyNoMoreInteractions(mail);
    }

    @Test
    void roleChangeAndTamperedJwtCannotUseExistingSession() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        String password = "test-fixture-password";
        auth.register(new Registration("Role Fixture", email, password));
        auth.verify(new Verification(email, capturedCode()));
        AuthSessionResponse session = auth.login(new Login(email, password, "mobile"));
        String token = session.accessToken();
        int signature = token.lastIndexOf('.') + 1;
        char replacement = token.charAt(signature) == 'A' ? 'B' : 'A';
        String tampered = token.substring(0, signature) + replacement + token.substring(signature + 1);
        assertEquals(401, get("/api/auth/me", tampered));
        jdbc.sql("update users set role='operator' where id=?").param(session.user().id()).update();
        assertEquals(401, get("/api/auth/me", token));
        assertBusinessCode("error.invalid-session", () -> auth.refresh(new Refresh(session.refreshToken(), "mobile")));
    }

    @Test
    void failedResendPreservesPreviousOtpAndForgotHidesDeliveryFailure() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        auth.register(new Registration("Fixture Driver", email, "fixture-password-one"));
        String previous = capturedCode();
        jdbc.sql("""
                update otp_verifications set created_at=now()-interval '2 minutes'
                where user_id=(select id from users where email=?)
                """).param(email).update();
        doThrow(new MailSendException("fixture")).when(mail).send(any(SimpleMailMessage.class));
        assertThrows(AuthDeliveryException.class, () -> auth.resend(email));
        auth.verify(new Verification(email, previous));
        String body = "{\"email\":\"" + email + "\"}";
        assertEquals(202, request("/api/auth/forgot-password", "POST", body, null));
        assertFalse(jdbc.sql("""
                select exists(select 1 from otp_verifications where purpose='reset_password'
                  and user_id=(select id from users where email=?))
                """).param(email).query(Boolean.class).single());
        verify(mail, times(3)).send(any(SimpleMailMessage.class));
    }

    @Test
    void failedInvitationRollsBackAndCanBeRepeated() {
        String email = UUID.randomUUID() + "@example.test";
        var invite = new Invitation("Fixture Operator", email);
        doThrow(new MailSendException("fixture")).doNothing().when(mail).send(any(SimpleMailMessage.class));
        assertThrows(AuthDeliveryException.class, () -> auth.invite(invite));
        assertFalse(jdbc.sql("select exists(select 1 from users where email=?)").param(email).query(Boolean.class).single());
        auth.invite(invite);
        verify(mail, times(2)).send(any(SimpleMailMessage.class));
    }

    @Test
    void mailFailureDoesNotCommitPartialRegistration() {
        String email = UUID.randomUUID() + "@example.test";
        doThrow(new MailSendException("Simulated transport error")).when(mail).send(any(SimpleMailMessage.class));
        assertThrows(AuthDeliveryException.class,
                () -> auth.register(new Registration("Transport Fixture", email, "test-fixture-password")));
        assertFalse(jdbc.sql("select exists(select 1 from users where email=?)").param(email).query(Boolean.class).single());
    }

    @Test
    void sameOtpAndRefreshAreSerialized() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        String password = "test-fixture-password";
        auth.register(new Registration("Concurrent Driver", email, password));
        Verification verification = new Verification(email, capturedCode());
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> attempt(() -> auth.verify(verification)));
            var second = pool.submit(() -> attempt(() -> auth.verify(verification)));
            assertNotEquals(first.get(), second.get());
            AuthSessionResponse session = auth.login(new Login(email, password, "mobile"));
            Refresh refresh = new Refresh(session.refreshToken(), "mobile");
            var refreshOne = pool.submit(() -> attempt(() -> auth.refresh(refresh)));
            var refreshTwo = pool.submit(() -> attempt(() -> auth.refresh(refresh)));
            assertNotEquals(refreshOne.get(), refreshTwo.get());
            assertEquals(401, get("/api/auth/me", session.accessToken()));
        }
    }

    private static boolean attempt(Runnable action) {
        try {
            action.run();
            return true;
        } catch (CustomBusinessException rejected) {
            return false;
        }
    }

    @Test
    void stationChatRequiresDriverAndReturnsCatalogFields() throws Exception {
        var operator = fixtureSession("operator");
        var driver = fixtureSession("driver");
        String path = "/api/v1/station-chat/messages";
        String body = "{\"question\":\"Tim tram Chat Catalog\"}";
        assertEquals(401, request(path, "POST", body, null));
        assertEquals(403, request(path, "POST", body, operator.accessToken()));
        assertEquals(400, request(path, "POST", "{\"question\":\" \"}", driver.accessToken()));
        UUID id = station(operator.user().id());
        jdbc.sql("update stations set name='Chat Catalog', price_per_kwh=3500 where id=?").param(id).update();
        UUID connectorType = connectorType("DC");
        jdbc.sql("insert into connectors(station_id,connector_type_id,power_kw) values (?,?,50)")
                .params(id, connectorType).update();
        var criteria = new StationChatRequest.Criteria("Chat Catalog", null, null, null, null, null, null, null);
        when(stationChat.interpret(any(StationChatRequest.class)))
                .thenReturn(new StationChatRequest.Interpretation(StationChatRequest.Intent.SEARCH, criteria));
        var http = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + driver.accessToken())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(http, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode(), response.body());
            var card = new tools.jackson.databind.json.JsonMapper().readTree(response.body())
                    .path("data").path("stations").get(0);
            assertEquals(id.toString(), card.path("id").asText());
            assertEquals("Chat Catalog", card.path("name").asText());
            assertEquals(3500, card.path("price_per_kwh").asInt());
            assertEquals(1, card.path("connector_codes").size());
        }
    }

    private UUID station(UUID operator) {
        return jdbc.sql("insert into stations(operator_id,name,address,lat,lng) values(?, 'Fixture','Fixture',0,0) returning id")
                .param(operator).query(UUID.class).single();
    }

    private java.math.BigDecimal stationPrice(UUID station) {
        return jdbc.sql("select price_per_kwh from stations where id=?")
                .param(station).query(java.math.BigDecimal.class).single();
    }

    private String capturedCode() {
        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(captor.capture());
        var matcher = Pattern.compile("\\b[0-9]{6}\\b").matcher(captor.getValue().getText());
        if (!matcher.find()) fail("Mock email did not contain an OTP");
        return matcher.group();
    }

    private int get(String path, String token) throws Exception {
        return request(path, "GET", "", token);
    }

    private void assertReviewStatus(String stationPath, String token, boolean expected) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + stationPath + "/reviews/me"))
                .header("Authorization", "Bearer " + token).GET().build();
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode());
            assertTrue(response.body().contains("\"has_reviewed\":" + expected));
        }
    }

    private int request(String path, String method, String body, String token) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
        if (token != null) builder.header("Authorization", "Bearer " + token);
        var request = builder.header("Content-Type", "application/json")
                .method(method, body.isEmpty() ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
                .build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        }
    }

    private static void assertBusinessCode(String code, org.junit.jupiter.api.function.Executable action) {
        assertEquals(code, assertThrows(CustomBusinessException.class, action).getCode());
    }
}
