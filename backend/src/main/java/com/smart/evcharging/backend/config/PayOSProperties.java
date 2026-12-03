package com.smart.evcharging.backend.config;

import java.net.URI;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class PayOSProperties {
    private final Environment environment;

    public PayOSProperties(Environment environment) {
        this.environment = environment;
    }

    public String value(String suffix) {
        return environment.getProperty("PAYOS_" + suffix, "");
    }

    public int expirationMinutes() {
        return environment.getProperty("PAYOS_PAYMENT_EXPIRATION_MINUTES", Integer.class, 15);
    }

    public boolean configured() {
        return StringUtils.hasText(value("CLIENT_ID")) && StringUtils.hasText(value("API_KEY"))
                && StringUtils.hasText(value("CHECKSUM_KEY"));
    }

    public boolean canCreate() {
        return configured() && webUrl(value("RETURN_URL")) && webUrl(value("CANCEL_URL"))
                && expirationMinutes() >= 1 && expirationMinutes() <= 1440;
    }

    private static boolean webUrl(String value) {
        try {
            URI uri = URI.create(value);
            return uri.getHost() != null && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()));
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }
}
