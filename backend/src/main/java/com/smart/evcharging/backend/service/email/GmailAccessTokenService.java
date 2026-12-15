package com.smart.evcharging.backend.service.email;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;

import static com.smart.evcharging.backend.service.email.EmailDeliveryException.Category.*;

final class GmailAccessTokenService {
    private final GmailHttp http;
    private final Clock clock;
    private final String form;
    private String cached;
    private Instant refreshAt = Instant.MIN;
    private EmailDeliveryException blocked;

    GmailAccessTokenService(GmailHttp http, Clock clock, String clientId, String secret, String refreshToken) {
        this.http = http;
        this.clock = clock;
        this.form = "grant_type=refresh_token&client_id=" + encode(clientId)
                + "&client_secret=" + encode(secret) + "&refresh_token=" + encode(refreshToken);
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    synchronized String token() {
        Instant now = clock.instant();
        if (blocked != null) throw blocked;
        if (cached != null && now.isBefore(refreshAt)) return cached;
        try {
            var response = http.post(form, null);
            var access = response.path("access_token");
            var expiry = response.path("expires_in");
            long seconds = expiry.asLong(0);
            if (!access.isString() || !access.asString().matches("[A-Za-z0-9._~+/=-]+")
                    || !expiry.isIntegralNumber() || !expiry.canConvertToLong()
                    || seconds <= 0 || seconds > Integer.MAX_VALUE
                    || !"Bearer".equalsIgnoreCase(response.path("token_type").asString("Bearer"))) {
                throw new EmailDeliveryException(INVALID_RESPONSE, 200);
            }
            refreshAt = now.plusSeconds(Math.max(0, seconds - 60));
            cached = access.asString();
            return cached;
        } catch (EmailDeliveryException ex) {
            // The credentials are immutable for this process. Require reconfiguration on rejection.
            if (ex.category == INVALID_GRANT || ex.category == INVALID_CLIENT) blocked = ex;
            throw ex;
        }
    }

    synchronized void invalidate(String rejected) {
        if (rejected.equals(cached)) cached = null;
    }
}
