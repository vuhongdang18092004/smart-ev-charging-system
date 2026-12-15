package com.smart.evcharging.backend.service.email;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static com.smart.evcharging.backend.service.email.EmailDeliveryException.Category.*;

final class GmailHttp {
    private static final JsonMapper JSON = new JsonMapper();
    private final HttpClient client;

    GmailHttp(HttpClient client) { this.client = client; }

    JsonNode post(String body, String token) {
        boolean oauth = token == null;
        var request = HttpRequest.newBuilder(URI.create(oauth
                ? "https://oauth2.googleapis.com/token"
                : "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"))
                .timeout(Duration.ofSeconds(3))
                .header("Content-Type", oauth ? "application/x-www-form-urlencoded" : "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        if (!oauth) request.header("Authorization", "Bearer " + token);
        HttpResponse<String> response;
        var pending = client.sendAsync(request.build(), HttpResponse.BodyHandlers.ofString());
        try {
            // Bound the body read too, even if the server already returned headers.
            response = pending.get(3, TimeUnit.SECONDS);
        } catch (TimeoutException ignored) {
            pending.cancel(true);
            throw new EmailDeliveryException(oauth ? READ_TIMEOUT : DELIVERY_UNKNOWN, 0);
        } catch (InterruptedException ignored) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw new EmailDeliveryException(oauth ? NETWORK : DELIVERY_UNKNOWN, 0);
        } catch (ExecutionException failure) {
            if (failure.getCause() instanceof HttpConnectTimeoutException) {
                throw new EmailDeliveryException(CONNECT_TIMEOUT, 0);
            }
            if (failure.getCause() instanceof HttpTimeoutException) {
                throw new EmailDeliveryException(oauth ? READ_TIMEOUT : DELIVERY_UNKNOWN, 0);
            }
            throw new EmailDeliveryException(oauth ? NETWORK : DELIVERY_UNKNOWN, 0);
        }
        int status = response.statusCode();
        JsonNode data;
        try {
            data = JSON.readTree(response.body());
        } catch (RuntimeException ignored) {
            data = JSON.createObjectNode();
        }
        if (status == 200) return data;
        var error = data.path("error");
        String reason = error.path("errors").path(0).path("reason").asString("");
        var category = switch (status) {
            case 429 -> QUOTA;
            case 403 -> switch (reason) {
                case "rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded", "quotaExceeded" -> QUOTA;
                default -> PERMISSION_DENIED;
            };
            case 400, 401 -> oauth ? switch (error.asString("")) {
                case "invalid_grant" -> INVALID_GRANT;
                case "invalid_client" -> INVALID_CLIENT;
                default -> OAUTH_AUTH;
            } : status == 401 ? AUTHENTICATION : INVALID_REQUEST;
            default -> UNAVAILABLE;
        };
        throw new EmailDeliveryException(category, status);
    }
}
