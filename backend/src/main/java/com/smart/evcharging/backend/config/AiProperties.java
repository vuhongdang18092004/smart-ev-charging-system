package com.smart.evcharging.backend.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties("app.ai")
public record AiProperties(String apiKey, String model,
        @Min(1) @Max(32) int workers, @Min(1) @Max(128) int queueCapacity,
        @Min(1) @Max(256) int maxSubscriptions, @Min(1) @Max(100) int contextMessages,
        @Min(15000) @Max(200000) int contextTokenBudget, @Min(64) @Max(8192) int maxOutputTokens,
        @Min(5) @Max(180) int generationTimeoutSeconds) {
    @Override
    public String toString() {
        return "AiProperties[credentials redacted]";
    }
}
