package com.smart.evcharging.backend.service.ai;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.AiProperties;
import com.smart.evcharging.backend.entity.AiMessage.Role;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.function.Consumer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class GeminiClient implements AiProvider {
    private static final URI API = URI.create("https://generativelanguage.googleapis.com/v1beta/models/");
    private final AiProperties properties;
    private final ObjectMapper json;
    private final HttpClient http;
    private final URI api;

    @Autowired
    public GeminiClient(AiProperties properties, ObjectMapper json) {
        this(properties, json, HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build(), API);
    }

    GeminiClient(AiProperties properties, ObjectMapper json, HttpClient http, URI api) {
        this.properties = properties;
        this.json = json;
        this.http = http;
        this.api = api;
    }

    @Override
    public void requireConfigured() {
        if (properties.apiKey() == null || properties.apiKey().isBlank() || properties.model() == null
                || !properties.model().matches("gemini-[A-Za-z0-9._-]{1,100}")) {
            throw failure(AI_NOT_CONFIGURED, HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    @Override
    public void stream(Context context, CancellationToken cancellation, Consumer<String> onDelta) {
        requireConfigured();
        cancellation.check();
        var contents = new java.util.ArrayList<Object>();
        contents.addAll(context.turns().stream().map(turn -> Map.of(
                "role", turn.role() == Role.USER ? "user" : "model", "parts", List.of(Map.of("text", turn.text())))).toList());
        var body = new java.util.HashMap<String, Object>();
        body.put("systemInstruction", Map.of("parts", List.of(Map.of("text", context.instruction()))));
        body.put("contents", contents);
        body.put("generationConfig", Map.of("maxOutputTokens", properties.maxOutputTokens()));
        if (!context.declarations().isEmpty()) body.put("tools", List.of(Map.of("functionDeclarations",
                context.declarations().stream().map(d -> Map.of("name", d.name(),
                        "description", d.description(), "parametersJsonSchema", d.inputSchema())).toList())));
        int count = 0;
        for (int round = 0; round <= 4; round++) {
            cancellation.check();
            var parts = new java.util.ArrayList<JsonNode>();
            runRound(body, cancellation, onDelta, context.execute() == null ? null : parts);
            var calls = parts.stream().filter(part -> part.has("functionCall")).toList();
            if (calls.isEmpty()) return;
            if (round == 4 || (count += calls.size()) > 8) throw failure(AI_TOOL_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY);
            var replies = new java.util.ArrayList<Object>();
            for (var part : calls) {
                cancellation.check();
                var call = part.path("functionCall");
                String name = call.path("name").asText(), id = call.path("id").asText(null);
                var response = json.createObjectNode().put("name", name);
                if (id != null) response.put("id", id);
                response.set("response", context.execute().execute(name, id,
                        call.has("args") ? call.path("args") : json.createObjectNode()));
                replies.add(Map.of("functionResponse", response));
            }
            contents.add(Map.of("role", "model", "parts", parts));
            contents.add(Map.of("role", "user", "parts", replies));
        }
    }

    private void runRound(Map<String, Object> body, CancellationToken cancellation,
            Consumer<String> onDelta, List<JsonNode> parts) {
        try {
            var request = HttpRequest.newBuilder(URI.create(api + properties.model() + ":streamGenerateContent?alt=sse"))
                    .timeout(Duration.ofSeconds(properties.generationTimeoutSeconds()))
                    .header("x-goog-api-key", properties.apiKey()).header("Accept", "text/event-stream")
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream input = response.body()) {
                cancellation.onCancel(() -> close(input));
                if (response.statusCode() != 200) throw classifyResponse(response.statusCode(), input);
                parse(input, cancellation, onDelta, parts);
            } finally {
                cancellation.clear();
            }
        } catch (HttpTimeoutException ex) {
            throw failure(AI_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new CancellationException();
        } catch (IOException | JacksonException | IllegalArgumentException ex) {
            cancellation.check();
            throw failure(AI_UPSTREAM, HttpStatus.BAD_GATEWAY);
        }
    }

    void parse(InputStream input, CancellationToken cancellation, Consumer<String> onDelta) throws IOException {
        parse(input, cancellation, onDelta, null);
    }

    private void parse(InputStream input, CancellationToken cancellation, Consumer<String> onDelta,
            List<JsonNode> parts) throws IOException {
        var reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8));
        var frame = new StringBuilder();
        boolean finished = false;
        boolean hasText = false;
        boolean hasCalls = false;
        for (String line; (line = reader.readLine()) != null;) {
            cancellation.check();
            if (line.startsWith("data:")) {
                frame.append(line.substring(5).stripLeading()).append('\n');
                if (frame.length() > 256_000) throw failure(AI_UPSTREAM, HttpStatus.BAD_GATEWAY);
            } else if (line.isEmpty() && !frame.isEmpty()) {
                JsonNode event = json.readTree(frame.toString());
                frame.setLength(0);
                if (event.has("error")) throw upstream(event.path("error").path("code").asInt(502), event.path("error"));
                if (event.path("promptFeedback").has("blockReason")) {
                    throw failure(AI_RESPONSE_BLOCKED, HttpStatus.UNPROCESSABLE_ENTITY);
                }
                for (JsonNode candidate : event.path("candidates")) {
                    String reason = candidate.path("finishReason").asText("");
                    if (!reason.isEmpty() && !reason.equals("STOP") && !reason.equals("MAX_TOKENS")) {
                        throw failure(AI_RESPONSE_BLOCKED, HttpStatus.UNPROCESSABLE_ENTITY);
                    }
                    for (JsonNode part : candidate.path("content").path("parts")) {
                        if (part.has("executableCode") || (part.has("functionCall") && parts == null)) {
                            throw failure(AI_TOOL_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY);
                        }
                        if (parts != null && (part.has("thoughtSignature") || part.has("functionCall") || part.has("text"))) {
                            if (parts.size() >= 4096) throw failure(AI_UPSTREAM, HttpStatus.BAD_GATEWAY);
                            parts.add(part);
                        }
                        hasCalls |= part.has("functionCall");
                        if (part.path("text").isString() && !part.path("thought").asBoolean(false)) {
                            cancellation.check();
                            String text = part.path("text").asText();
                            hasText |= !text.isBlank();
                            onDelta.accept(text);
                        }
                    }
                    finished |= reason.equals("STOP") || reason.equals("MAX_TOKENS");
                }
                if (finished && (hasText || hasCalls)) return;
            }
        }
        if (!finished || !(hasText || hasCalls)) throw failure(AI_UPSTREAM, HttpStatus.BAD_GATEWAY);
    }

    private CustomBusinessException classifyResponse(int status, InputStream body) throws IOException {
        if (status == 400) {
            byte[] limited = body.readNBytes(16_385);
            if (limited.length <= 16_384) {
                try {
                    var response = json.readTree(limited);
                    if (response != null) return upstream(status, response.path("error"));
                } catch (JacksonException ignored) {
                    // Upstream error bodies may not be JSON. Never include them in errors.
                }
            }
        }
        return upstream(status, null);
    }

    private static CustomBusinessException upstream(int status, JsonNode detail) {
        if (detail != null) {
            String rpcStatus = detail.path("status").asText("");
            if (rpcStatus.equals("UNAUTHENTICATED") || rpcStatus.equals("PERMISSION_DENIED")) {
                return failure(AI_UPSTREAM_AUTH, HttpStatus.BAD_GATEWAY);
            }
            if (rpcStatus.equals("RESOURCE_EXHAUSTED")) return failure(AI_UPSTREAM_LIMIT, HttpStatus.TOO_MANY_REQUESTS);
            for (JsonNode entry : detail.path("details")) {
                if (entry.path("reason").asText("").startsWith("API_KEY_")) {
                    return failure(AI_UPSTREAM_AUTH, HttpStatus.BAD_GATEWAY);
                }
            }
        }
        return switch (status) {
            case 401, 403 -> failure(AI_UPSTREAM_AUTH, HttpStatus.BAD_GATEWAY);
            case 429 -> failure(AI_UPSTREAM_LIMIT, HttpStatus.TOO_MANY_REQUESTS);
            case 408, 504 -> failure(AI_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
            case 500, 502, 503 -> failure(AI_UPSTREAM, HttpStatus.SERVICE_UNAVAILABLE);
            default -> failure(AI_UPSTREAM, HttpStatus.BAD_GATEWAY);
        };
    }

    private static CustomBusinessException failure(String code, HttpStatus status) {
        return new CustomBusinessException(code, status);
    }

    private static void close(InputStream input) {
        try {
            input.close();
        } catch (IOException ignored) {
            // Closing a disconnected upstream is best effort.
        }
    }
}
