package com.smart.evcharging.backend;

import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

@SpringBootTest
class BackendApplicationTests {
    @Autowired RequestMappingHandlerMapping mappings;

    @Test
    void contextLoads() {
        var paths=mappings.getHandlerMethods().keySet().stream().flatMap(mapping->mapping.getPatternValues().stream()).toList();
        assertTrue(paths.stream().noneMatch(path->path.startsWith("/api/v1/ai/")));
        assertTrue(paths.contains("/api/v1/suggestions/stations"));
    }

}
