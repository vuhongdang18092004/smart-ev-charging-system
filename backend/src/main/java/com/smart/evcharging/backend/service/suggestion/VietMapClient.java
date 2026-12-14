package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.StationSuggestionProperties;
import com.smart.evcharging.backend.config.VietMapProperties;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@lombok.extern.slf4j.Slf4j
@Component
@EnableConfigurationProperties({VietMapProperties.class, StationSuggestionProperties.class})
public class VietMapClient {
    private static final String BASE = "https://maps.vietmap.vn/api/";
    private static final Set<String> LIMIT_CODES = Set.of("OVER_DAILY_LIMIT", "OVER_MONTHLY_LIMIT", "MAX_POINTS_EXCEED");
    private static final Set<String> UNREACHABLE_CODES = Set.of("ZERO_RESULTS", "NO_PATH", "ROUTE_NOT_FOUND", "POINT_NOT_FOUND",
            "CONNECTION_NOT_FOUND", "POINT_OUT_OF_BOUNDS", "NO_ROUTE", "ROUTE_ERROR", "NOT_FOUND");
    private final HttpClient http;
    private final ObjectMapper json;
    private final VietMapProperties settings;
    private final StationSuggestionProperties suggestion;

    @Autowired
    public VietMapClient(ObjectMapper json, VietMapProperties settings, StationSuggestionProperties suggestion) {
        this(HttpClient.newBuilder().connectTimeout(settings.connectTimeout()).build(), json, settings, suggestion);
    }

    VietMapClient(HttpClient http, ObjectMapper json, VietMapProperties settings, StationSuggestionProperties suggestion) {
        this.http = http;
        this.json = json;
        this.settings = settings;
        this.suggestion = suggestion;
    }

    public record ResolvedPlace(Point point, List<String> options) {}

    public ResolvedPlace resolvePlace(String name, Runnable checkCancellation) {
        checkCancellation.run();
        var candidates = placeGet("search/v4", "&text=" + encode(name));
        if (!candidates.isArray()) throw invalid();
        var options = candidates.valueStream().filter(node -> node.path("ref_id").isString()
                && !node.path("ref_id").asText().isBlank()).limit(5).toList();
        if (options.isEmpty()) return new ResolvedPlace(null, List.of());
        var exact = options.stream().filter(node -> node.path("name").asText("").strip().equalsIgnoreCase(name.strip())
                || node.path("display").asText("").strip().equalsIgnoreCase(name.strip())).toList();
        var choices = exact.isEmpty() ? options : exact;
        if (choices.size() != 1) return new ResolvedPlace(null, choices.stream()
                .map(node -> node.path("display").asText("")).map(label -> label.substring(0, Math.min(label.length(), 255))).toList());
        checkCancellation.run();
        var place = placeGet("place/v4", "&refid=" + encode(choices.getFirst().path("ref_id").asText()));
        checkCancellation.run();
        var point = new Point(number(place.path("lat"), false), number(place.path("lng"), false));
        if (!point.valid()) throw invalid();
        return new ResolvedPlace(point, List.of());
    }

    private JsonNode placeGet(String path, String params) {
        if (settings.apiKey() == null || settings.apiKey().isBlank()) {
            throw failure(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        }
        try {
            var response = http.send(HttpRequest.newBuilder(URI.create(BASE + path + "?apikey=" + encode(settings.apiKey()) + params))
                    .timeout(settings.requestTimeout()).GET().build(), HttpResponse.BodyHandlers.ofString());
            return switch (response.statusCode()) {
                case 200 -> json.readTree(response.body());
                case 401, 403 -> throw failure(ErrorCodes.SUGGESTION_MAP_AUTH, HttpStatus.BAD_GATEWAY);
                case 423, 429, 503 -> throw failure(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
                case 504 -> throw failure(ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
                default -> throw invalid();
            };
        } catch (HttpTimeoutException ex) {
            throw failure(ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new java.util.concurrent.CancellationException();
        } catch (IOException | IllegalArgumentException | tools.jackson.core.JacksonException ex) {
            throw invalid();
        }
    }

    private static final String ROUTE_PATH = "route/v4";
    private static final String OPTIONS = "&vehicle=car&points_encoded=false";
    public static final String ROUTING_PROFILE = BASE + ROUTE_PATH + OPTIONS;
    private final java.util.concurrent.atomic.AtomicLong routeCalls = new java.util.concurrent.atomic.AtomicLong();

    public Duration routeTimeout() { return settings.requestTimeout(); }

    public Route route(Point origin, Point destination) {
        long start = System.nanoTime();
        try {
            return readRoute(origin, destination);
        } finally {
            log.debug("VietMap Route calls={} elapsedMs={}", routeCalls.get(), elapsedMs(start));
        }
    }

    private Route readRoute(Point origin, Point destination) {
        var reply = get(ROUTE_PATH, List.of(origin, destination), "", true);
        JsonNode body = reply.body();
        JsonNode paths = body.path("paths");
        if (paths.isArray() && paths.isEmpty()) throw failure(ErrorCodes.SUGGESTION_UNREACHABLE, HttpStatus.UNPROCESSABLE_ENTITY);
        JsonNode path = paths.path(0);
        JsonNode geometry = path.path("points");
        boolean geoJson = geometry.isObject();
        JsonNode coordinates = geoJson ? geometry.path("coordinates") : geometry;
        if (!coordinates.isArray() || coordinates.size() < 2) {
            throw reply.invalid(!paths.isArray() ? "missing_paths" : !coordinates.isArray()
                    ? "invalid_polyline_type" : "short_polyline");
        }
        List<Point> points = new ArrayList<>();
        for (JsonNode coordinate : coordinates) {
            var point = new Point(reply.metric(coordinate.path(geoJson ? 1 : 0), "latitude"),
                    reply.metric(coordinate.path(geoJson ? 0 : 1), "longitude"));
            if (!point.valid()) throw reply.invalid("coordinate_range");
            points.add(point);
        }
        if (points.stream().allMatch(points.getFirst()::equals)) throw reply.invalid("zero_length_geometry");
        return new Route(reply.metric(path.path("distance"), "distance") / 1000,
                reply.metric(path.path("time"), "time") / 60_000, List.copyOf(points));
    }

    public Matrix matrix(Point origin, Point destination, List<Point> stations) {
        List<DirectionalLegs> result = new ArrayList<>();
        int elements = 0;
        int size = suggestion.matrixBatchSize();
        for (int i = 0; i < stations.size(); i += size) {
            var batch = stations.subList(i, Math.min(i + size, stations.size()));
            Direction inbound = direction(origin, batch, true);
            Direction outbound = destination == null ? new Direction(java.util.Collections.nCopies(batch.size(), null), 0)
                    : direction(destination, batch, false);
            elements += inbound.elements() + outbound.elements();
            for (int j = 0; j < batch.size(); j++) {
                result.add(new DirectionalLegs(inbound.legs().get(j), outbound.legs().get(j)));
            }
        }
        return new Matrix(List.copyOf(result), elements);
    }

    private Direction direction(Point endpoint, List<Point> stations, boolean inbound) {
        var points = new ArrayList<Point>();
        points.add(endpoint);
        points.addAll(stations);
        String ids = IntStream.rangeClosed(1, stations.size()).mapToObj(Integer::toString).collect(Collectors.joining(";"));
        String axes = "&sources=" + encode(inbound ? "0" : ids) + "&destinations=" + encode(inbound ? ids : "0");
        var distanceReply = get("matrix/v4", points, axes + "&annotation=distance", false);
        JsonNode body = distanceReply.body();
        int n = stations.size();
        int elements = n;
        if (UNREACHABLE_CODES.contains(body.path("code").asText(""))) {
            return new Direction(java.util.Collections.nCopies(n, null), elements);
        }
        JsonNode distances = body.path("distances");
        if (!shape(distances, inbound, n)) throw distanceReply.invalid("distance_shape");
        var durationReply = distanceReply;
        JsonNode durations = body.path("durations");
        if (durations.isMissingNode() || durations.isNull()) {
            durationReply = get("matrix/v4", points, axes + "&annotation=duration", false);
            JsonNode durationResponse = durationReply.body();
            elements += n;
            if (UNREACHABLE_CODES.contains(durationResponse.path("code").asText(""))) {
                return new Direction(java.util.Collections.nCopies(n, null), elements);
            }
            durations = durationResponse.path("durations");
        }
        if (!shape(durations, inbound, n)) throw durationReply.invalid("duration_shape");
        List<Leg> legs = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            int row = inbound ? 0 : i;
            int col = inbound ? i : 0;
            JsonNode distance = distances.path(row).path(col), time = durations.path(row).path(col);
            legs.add(distance.isNull() || time.isNull() ? null : new Leg(distanceReply.metric(distance, "distance") / 1000,
                    durationReply.metric(time, "duration") / 60));
        }
        return new Direction(legs, elements);
    }

    private static boolean shape(JsonNode matrix, boolean inbound, int n) {
        if (!matrix.isArray() || matrix.size() != (inbound ? 1 : n)) return false;
        for (JsonNode row : matrix) {
            if (!row.isArray() || row.size() != (inbound ? n : 1)) return false;
        }
        return true;
    }

    // Keep diagnostics per request. Never log a URL, response body, exception message or arbitrary provider text.
    // Preserve the existing public error for suggestion and automatic previews.
    public static final class ProviderQuotaExceeded extends CustomBusinessException {
        public ProviderQuotaExceeded() {
            super(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    private record Reply(JsonNode body, String api, int status, int points, String matrix, long elapsedMs) {
        CustomBusinessException invalid(String reason) {
            return problem(reason, ErrorCodes.SUGGESTION_MAP_INVALID, HttpStatus.BAD_GATEWAY, null);
        }

        double metric(JsonNode value, String field) {
            try {
                return number(value, !field.equals("latitude") && !field.equals("longitude"));
            } catch (CustomBusinessException ex) {
                throw invalid("invalid_" + field);
            }
        }

        CustomBusinessException problem(String reason, String error, HttpStatus mapped, Exception exception) {
            String code = body == null ? "" : body.path("code").asText("");
            String safeCode = code.isEmpty() ? "absent" : LIMIT_CODES.contains(code) || UNREACHABLE_CODES.contains(code)
                    || "OK".equals(code) || code.matches("[0-9]{3}") ? code : "other";
            JsonNode geometry = body == null ? null : body.path("paths").path(0).path("points");
            if (geometry != null && geometry.isObject()) geometry = geometry.path("coordinates");
            log.warn("VietMap api={} http={} code={} points={} matrix={} polyline={} elapsedMs={} reason={} exception={}",
                    api, status, safeCode, points, matrix, geometry != null && geometry.isArray() ? geometry.size() : 0,
                    elapsedMs, reason, exception == null ? "CustomBusinessException" : exception.getClass().getSimpleName());
            if (ErrorCodes.SUGGESTION_MAP_UNAVAILABLE.equals(error)
                    && ("OVER_DAILY_LIMIT".equals(code) || "OVER_MONTHLY_LIMIT".equals(code))) {
                return new ProviderQuotaExceeded();
            }
            return failure(error, mapped);
        }
    }

    private Reply get(String path, List<Point> points, String query, boolean route) {
        long start = System.nanoTime();
        int status = 0;
        String api = route ? path : path + (query.endsWith("duration") ? "/duration" : "/distance");
        int n = points.size() - 1;
        String matrix = route ? "-" : query.startsWith("&sources=0&") ? "1x" + n : n + "x1";
        if (settings.apiKey() == null || settings.apiKey().isBlank()) {
            throw new Reply(null, api, 0, points.size(), matrix, 0).problem("missing_key",
                    ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE, null);
        }
        StringBuilder url = new StringBuilder(BASE).append(path).append("?apikey=").append(encode(settings.apiKey()))
                .append(OPTIONS);
        for (Point point : points) url.append("&point=").append(encode(point.latitude() + "," + point.longitude()));
        try {
            if (route) routeCalls.incrementAndGet();
            var response = http.send(HttpRequest.newBuilder(URI.create(url + query))
                    .timeout(settings.requestTimeout()).GET().build(), HttpResponse.BodyHandlers.ofString());
            status = response.statusCode();
            long elapsed = elapsedMs(start);
            JsonNode node;
            try {
                node = json.readTree(response.body());
            } catch (tools.jackson.core.JacksonException ex) {
                if (status != 401 && status != 403 && status != 423 && status != 429 && status != 503 && status != 504) throw ex;
                node = null;
            }
            var reply = new Reply(node, api, status, points.size(), matrix, elapsed);
            if (status == 401 || status == 403 || status == 423)
                throw reply.problem("auth", ErrorCodes.SUGGESTION_MAP_AUTH, HttpStatus.BAD_GATEWAY, null);
            if (status == 429 || status == 503)
                throw reply.problem("unavailable", ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE, null);
            if (status == 504)
                throw reply.problem("timeout", ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT, null);
            if (node == null || !node.isObject()) throw reply.invalid("invalid_body");
            String code = node.path("code").asText("");
            if (LIMIT_CODES.contains(code))
                throw reply.problem("limit", ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE, null);
            if (status >= 200 && status < 300 && UNREACHABLE_CODES.contains(code)) {
                if (route) throw failure(ErrorCodes.SUGGESTION_UNREACHABLE, HttpStatus.UNPROCESSABLE_ENTITY);
                return reply;
            }
            if (status < 200 || status >= 300) throw reply.invalid("http_status");
            if (route && "ERROR_UNKNOWN".equals(code)) {
                var paths = node.path("paths");
                String message = node.path("messages").asText("").strip();
                if (paths.isArray() && paths.isEmpty()) {
                    if (message.startsWith("Cannot find point 0:"))
                        throw failure(ErrorCodes.ROUTE_START_UNREACHABLE, HttpStatus.UNPROCESSABLE_ENTITY);
                    if (message.startsWith("Cannot find point 1:"))
                        throw failure(ErrorCodes.ROUTE_END_UNREACHABLE, HttpStatus.UNPROCESSABLE_ENTITY);
                }
                throw reply.problem("provider_unknown", ErrorCodes.ROUTE_PROVIDER_UNKNOWN, HttpStatus.BAD_GATEWAY, null);
            }
            if (!code.equals("OK") && (!route || !code.isEmpty())) throw reply.invalid("provider_code");
            return reply;
        } catch (HttpTimeoutException e) {
            throw new Reply(null, api, status, points.size(), matrix, elapsedMs(start))
                    .problem("timeout", ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Reply(null, api, status, points.size(), matrix, elapsedMs(start))
                    .problem("interrupted", ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE, e);
        } catch (IOException | IllegalArgumentException | tools.jackson.core.JacksonException e) {
            throw new Reply(null, api, status, points.size(), matrix, elapsedMs(start))
                    .problem(status == 0 ? "transport" : "json", ErrorCodes.SUGGESTION_MAP_INVALID, HttpStatus.BAD_GATEWAY, e);
        }
    }

    private static long elapsedMs(long start) {
        return java.util.concurrent.TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
    }

    private static double number(JsonNode node, boolean nonnegative) {
        if (!node.isNumber()) throw invalid();
        double value = node.asDouble();
        if (!Double.isFinite(value) || nonnegative && value < 0) throw invalid();
        return value;
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static CustomBusinessException invalid() {
        return failure(ErrorCodes.SUGGESTION_MAP_INVALID, HttpStatus.BAD_GATEWAY);
    }

    private static CustomBusinessException failure(String code, HttpStatus status) {
        return new CustomBusinessException(code, status);
    }

    private record Direction(List<Leg> legs, int elements) {}
}
