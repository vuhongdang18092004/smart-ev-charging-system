package com.smart.evcharging.backend.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("vietmap")
public record VietMapProperties(String apiKey, @DefaultValue("2s") Duration connectTimeout,
        @DefaultValue("5s") Duration requestTimeout) {
    @Override
    public String toString() {
        return "VietMapProperties[connectTimeout=" + connectTimeout + ", requestTimeout=" + requestTimeout + "]";
    }
}
