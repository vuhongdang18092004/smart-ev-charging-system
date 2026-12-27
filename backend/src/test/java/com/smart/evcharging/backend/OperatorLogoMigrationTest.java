package com.smart.evcharging.backend;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.util.Base64;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import tools.jackson.databind.json.JsonMapper;

// Only run against a disposable, loopback PostgreSQL database named chargeops_test.
@EnabledIfEnvironmentVariable(named = "CHARGEOPS_TEST_PG_URL",
        matches = "jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/chargeops_test")
class OperatorLogoMigrationTest {
    @Test
    void upgradesExistingOperatorsAndStartsWithValidatedSchemaAndWorkingRefresh() throws Exception {
        String url = System.getenv("CHARGEOPS_TEST_PG_URL");
        String user = "chargeops_test";
        String schema = "chargeops_test_" + UUID.randomUUID().toString().replace("-", "");
        String fresh = "chargeops_test_" + UUID.randomUUID().toString().replace("-", "");
        Flyway.configure().dataSource(url, user, "").schemas(schema).target("22").load().migrate();
        String schemaUrl = url + "?currentSchema=" + schema;
        UUID operator = UUID.randomUUID();
        UUID otherOperator = UUID.randomUUID();
        String password = "test-password-123";
        try (var connection = DriverManager.getConnection(schemaUrl, user, "");
                var statement = connection.prepareStatement("""
                    INSERT INTO users(id,name,email,password_hash,role,status,email_verified)
                    VALUES (?, ?, ?, ?, ?, 'active', true)
                    """)) {
            statement.setObject(1, operator);
            statement.setString(2, "Test operator");
            statement.setString(3, "operator@example.test");
            statement.setString(4, new BCryptPasswordEncoder().encode(password));
            statement.setString(5, "operator");
            statement.executeUpdate();
            statement.setObject(1, UUID.randomUUID());
            statement.setString(2, "Test driver");
            statement.setString(3, "driver@example.test");
            statement.setString(5, "driver");
            statement.executeUpdate();
            try (var insert = connection.prepareStatement("INSERT INTO operator_profiles(user_id) VALUES (?)")) {
                insert.setObject(1, operator);
                insert.executeUpdate();
            }
            statement.setObject(1, otherOperator);
            statement.setString(2, "Other operator");
            statement.setString(3, "other@example.test");
            statement.setString(5, "operator");
            statement.executeUpdate();
            try (var insert = connection.prepareStatement("INSERT INTO operator_profiles(user_id) VALUES (?)")) {
                insert.setObject(1, otherOperator);
                insert.executeUpdate();
            }
            statement.setObject(1, UUID.randomUUID());
            statement.setString(2, "Test admin");
            statement.setString(3, "admin@example.test");
            statement.setString(5, "admin");
            statement.executeUpdate();
            try (var columns = connection.getMetaData().getColumns(null, schema, "operator_profiles", "logo_url")) {
                assertFalse(columns.next(), "V22 must not have logo_url");
            }
        }

        try (var context = new SpringApplicationBuilder(BackendApplication.class).run(
                "--spring.datasource.url=" + schemaUrl,
                "--spring.datasource.username=" + user, "--spring.datasource.password=",
                "--spring.flyway.enabled=true", "--spring.flyway.schemas=" + schema,
                "--spring.flyway.default-schema=" + schema, "--spring.jpa.hibernate.ddl-auto=validate",
                "--server.port=0", "--app.auth.enabled=true", "--app.auth.admin-email=",
                "--app.mail.provider=smtp", "--spring.mail.username=sender@example.test", "--spring.mail.password=fixture",
                "--app.auth.jwt-key=" + randomKey(), "--app.auth.otp-key=" + randomKey(),
                "--spring.jpa.show-sql=false")) {
            assertTrue(context.isActive());
            int port = ((ServletWebServerApplicationContext) context).getWebServer().getPort();
            try (var connection = DriverManager.getConnection(schemaUrl, user, "");
                    var statement = connection.createStatement()) {
                try (var rows = statement.executeQuery("SELECT logo_url FROM operator_profiles WHERE user_id='" + operator + "'")) {
                    assertTrue(rows.next());
                    assertNull(rows.getString(1));
                }
                try (var rows = statement.executeQuery("SELECT success FROM flyway_schema_history WHERE version='23'")) {
                    assertTrue(rows.next());
                    assertTrue(rows.getBoolean(1));
                }
            }
            var client = HttpClient.newHttpClient();
            var json = JsonMapper.builder().build();
            var login = post(client, port, "/api/auth/login",
                    "{\"email\":\"driver@example.test\",\"password\":\"" + password + "\",\"client\":\"mobile\"}");
            assertEquals(200, login.statusCode(), login.body());
            String refresh = json.readTree(login.body()).path("data").path("refresh_token").asText();
            assertFalse(refresh.isBlank());
            var rotated = post(client, port, "/api/auth/refresh",
                    "{\"refresh_token\":\"" + refresh + "\",\"client\":\"mobile\"}");
            assertEquals(200, rotated.statusCode(), rotated.body());
            String operatorToken = loginToken(client, port, json, "operator@example.test", password);
            String adminToken = loginToken(client, port, json, "admin@example.test", password);
            String logo = "{\"url\":\"https://example.test/logo.png\"}";
            var own = authenticated(client, port, "PUT", "/api/operators/" + operator + "/logo", operatorToken, logo);
            assertEquals(200, own.statusCode(), own.body());
            var forbidden = authenticated(client, port, "PUT", "/api/operators/" + otherOperator + "/logo", operatorToken, logo);
            assertEquals(403, forbidden.statusCode(), forbidden.body());
            var admin = authenticated(client, port, "PUT", "/api/operators/" + otherOperator + "/logo", adminToken, logo);
            assertEquals(200, admin.statusCode(), admin.body());
            var details = authenticated(client, port, "PUT", "/api/operators/" + operator, adminToken,
                    "{\"name\":\"Updated operator\",\"email\":\"operator@example.test\"}");
            assertEquals(200, details.statusCode(), details.body());
            assertEquals("https://example.test/logo.png", json.readTree(details.body()).path("data").path("logo_url").asText());
            var removed = authenticated(client, port, "DELETE", "/api/operators/" + operator + "/logo", operatorToken, null);
            assertEquals(200, removed.statusCode(), removed.body());
        }
        var migrated = Flyway.configure().dataSource(url, user, "").schemas(schema).load().migrate();
        assertEquals(0, migrated.migrationsExecuted);
        var empty = Flyway.configure().dataSource(url, user, "").schemas(fresh).load();
        assertTrue(empty.migrate().migrationsExecuted > 0);
        assertEquals(0, empty.migrate().migrationsExecuted);
        empty.validate();
    }

    private static String randomKey() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getEncoder().encodeToString(bytes);
    }

    private static HttpResponse<String> post(HttpClient client, int port, String path, String body) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),
                HttpResponse.BodyHandlers.ofString());
    }

    private static String loginToken(HttpClient client, int port, JsonMapper json, String email, String password) throws Exception {
        var response = post(client, port, "/api/auth/login",
                "{\"email\":\"" + email + "\",\"password\":\"" + password + "\",\"client\":\"web\"}");
        assertEquals(200, response.statusCode(), response.body());
        return json.readTree(response.body()).path("data").path("access_token").asText();
    }

    private static HttpResponse<String> authenticated(HttpClient client, int port, String method, String path,
            String token, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Authorization", "Bearer " + token);
        if (body != null) request.header("Content-Type", "application/json");
        return client.send(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
}
