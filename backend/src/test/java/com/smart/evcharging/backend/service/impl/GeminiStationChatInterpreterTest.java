package com.smart.evcharging.backend.service.impl;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.StationChatRequest;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Queue;
import java.util.concurrent.atomic.AtomicInteger;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.slf4j.LoggerFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class GeminiStationChatInterpreterTest {
    private HttpServer server;
    private final AtomicInteger calls = new AtomicInteger();
    private final Queue<Integer> statuses = new ArrayDeque<>();
    private boolean addRetryAfter = true;
    private final String apiKey = "fixture-secret-key";
    private final String userText = "private station question fixture";

    @BeforeEach void start() throws Exception {
        calls.set(0);
        statuses.clear();
        addRetryAfter = true;
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1beta/models/test-model:generateContent", exchange -> {
            calls.incrementAndGet();
            String request = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            assertTrue(request.contains(userText));
            assertEquals(apiKey, exchange.getRequestHeaders().getFirst("x-goog-api-key"));
            int status = statuses.isEmpty() ? 200 : statuses.remove();
            if (status == 429 && addRetryAfter) exchange.getResponseHeaders().add("Retry-After", "0");
            String body = status == 200 ? success() : "{\"error\":\"upstream fixture\"}";
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }
    @AfterEach void stop() { server.stop(0); }

    private GeminiStationChatInterpreter interpreter(long readMs, int retries, long deadlineMs, long backoffMs) {
        return new GeminiStationChatInterpreter(apiKey, "test-model", 1000, readMs, retries, deadlineMs,
                backoffMs, "http://127.0.0.1:" + server.getAddress().getPort());
    }
    private StationChatRequest request() { return new StationChatRequest(userText, null); }
    private static String success() { return "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{\\\"intent\\\":\\\"CLARIFY\\\",\\\"criteria\\\":null}\"}]}}]}"; }

    @Test void successMakesOneRequest() { statuses.add(200); assertNotNull(interpreter(500, 2, 2000, 0).interpret(request())); assertEquals(1, calls.get()); }
    @Test void retries503ThenSucceeds() { statuses.add(503); statuses.add(503); statuses.add(200); assertNotNull(interpreter(500, 2, 3000, 0).interpret(request())); assertEquals(3, calls.get()); }
    @Test void always503StopsAfterConfiguredRetries() { statuses.add(503); statuses.add(503); statuses.add(503); assertUnavailable(interpreter(500, 2, 3000, 0)); assertEquals(3, calls.get()); }

    @Test void clientTimeoutRetriesOnlyWithinDeadline() {
        server.removeContext("/v1beta/models/test-model:generateContent");
        server.createContext("/v1beta/models/test-model:generateContent", exchange -> {
            calls.incrementAndGet();
            try { Thread.sleep(200); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
            try { exchange.sendResponseHeaders(200, -1); } catch (Exception ignored) { }
            exchange.close();
        });
        assertUnavailable(interpreter(50, 2, 125, 0));
        assertTrue(calls.get() <= 2);
        assertTrue(calls.get() >= 1);
    }

    @Test void clientErrorsDoNotRetry() {
        for (int status : new int[]{400, 401, 403, 404}) {
            calls.set(0); statuses.clear(); statuses.add(status);
            assertUnavailable(interpreter(500, 2, 3000, 0));
            assertEquals(1, calls.get(), "status=" + status);
        }
    }
    @Test void rateLimitHonorsRetryAfterAndRetriesOnlyWithinBudget() {
        statuses.add(429); statuses.add(200);
        assertNotNull(interpreter(500, 2, 1000, 0).interpret(request()));
        assertEquals(2, calls.get());
    }
    @Test void rateLimitWithoutRetryAfterDoesNotRetry() {
        addRetryAfter = false;
        statuses.add(429);
        assertThrows(CustomBusinessException.class, () -> interpreter(500, 2, 1000, 0).interpret(request()));
        assertEquals(1, calls.get());
    }
    @Test void malformedResponseMapsToExistingUnavailableContract() {
        server.removeContext("/v1beta/models/test-model:generateContent");
        server.createContext("/v1beta/models/test-model:generateContent", exchange -> {
            calls.incrementAndGet(); byte[] body = "not-json".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, body.length); exchange.getResponseBody().write(body); exchange.close();
        });
        assertUnavailable(interpreter(500, 0, 1000, 0)); assertEquals(1, calls.get());
    }
    @Test void contractAndLogsDoNotExposeKeyOrConversation() {
        server.removeContext("/v1beta/models/test-model:generateContent");
        server.createContext("/v1beta/models/test-model:generateContent", exchange -> {
            calls.incrementAndGet();
            exchange.getRequestBody().readAllBytes();
            String body = "{\"error\":\"apiKey: " + apiKey + "; question: " + userText + "; Authorization: Bearer "
                    + apiKey + "; padding=" + "x".repeat(800) + "\"}";
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(503, bytes.length);
            exchange.getResponseBody().write(bytes); exchange.close();
        });
        Logger logger = (Logger) LoggerFactory.getLogger(GeminiStationChatInterpreter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start(); logger.addAppender(appender);
        try {
            assertUnavailable(interpreter(500, 0, 1000, 0));
        } finally { logger.detachAppender(appender); appender.stop(); }
        assertEquals(1, calls.get());
        assertFalse(appender.list.isEmpty());
        boolean sawStatus = false;
        for (ILoggingEvent event : appender.list) {
            String message = event.getFormattedMessage();
            String template = event.getMessage();
            String args = java.util.Arrays.toString(event.getArgumentArray());
            assertFalse(message.contains(apiKey));
            assertFalse(template.contains(apiKey));
            assertFalse(args.contains(apiKey));
            assertFalse(message.contains(userText));
            assertFalse(template.contains(userText));
            assertFalse(args.contains(userText));
            assertFalse(args.contains("x-goog-api-key"));
            assertFalse(message.contains("x".repeat(513)));
            sawStatus |= message.contains("status=503");
        }
        assertTrue(sawStatus);
        assertEquals(ErrorCodes.STATION_CHAT_UNAVAILABLE,
                assertThrows(CustomBusinessException.class, () -> {
                    statuses.add(400); interpreter(500, 0, 1000, 0).interpret(request());
                }).getCode());
    }
    private void assertUnavailable(GeminiStationChatInterpreter target) {
        CustomBusinessException error = assertThrows(CustomBusinessException.class, () -> target.interpret(request()));
        assertEquals(ErrorCodes.STATION_CHAT_UNAVAILABLE, error.getCode());
    }
}
