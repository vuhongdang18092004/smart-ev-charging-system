package com.smart.evcharging.backend;

import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@org.springframework.test.context.TestPropertySource(properties = {
        "app.mail.provider=smtp", "spring.mail.username=sender@example.test", "spring.mail.password=fixture"
})
@SpringBootTest
@Testcontainers
class BackendApplicationTests {
    static {
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:18.4")
            .withDatabaseName("chargeops_test")
            .withUsername("chargeops_test")
            .withPassword("chargeops_test");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("DB_HOST", POSTGRES::getHost);
        registry.add("DB_PORT", POSTGRES::getFirstMappedPort);
        registry.add("DB_NAME", POSTGRES::getDatabaseName);
        registry.add("DB_USERNAME", POSTGRES::getUsername);
        registry.add("DB_PASSWORD", POSTGRES::getPassword);
        registry.add("FLYWAY_ENABLED", () -> "true");
    }

    @Autowired RequestMappingHandlerMapping mappings;

    @Test
    void contextLoads() {
        var paths=mappings.getHandlerMethods().keySet().stream().flatMap(mapping->mapping.getPatternValues().stream()).toList();
        assertTrue(paths.stream().noneMatch(path->path.startsWith("/api/v1/ai/")));
        assertTrue(paths.contains("/api/v1/suggestions/stations"));
    }

}
