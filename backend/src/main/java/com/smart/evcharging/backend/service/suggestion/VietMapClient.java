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

    public Route route(Point origin, Point destination) {
        JsonNode body = get("route/v4", List.of(origin, destination), "", true);
        JsonNode paths = body.path("paths");
        if (paths.isArray() && paths.isEmpty()) throw failure(ErrorCodes.SUGGESTION_UNREACHABLE, HttpStatus.UNPROCESSABLE_ENTITY);
        JsonNode path = paths.path(0);
        JsonNode geometry = path.path("points");
        boolean geoJson = geometry.isObject();
        JsonNode coordinates = geoJson ? geometry.path("coordinates") : geometry;
        if (!coordinates.isArray() || coordinates.size() < 2) throw invalid();
        List<Point> points = new ArrayList<>();
        for (JsonNode coordinate : coordinates) {
            var point = new Point(number(coordinate.path(geoJson ? 1 : 0), false),
                    number(coordinate.path(geoJson ? 0 : 1), false));
            if (!point.valid()) throw invalid();
            points.add(point);
        }
        return new Route(number(path.path("distance"), true) / 1000,
                number(path.path("time"), true) / 60_000, List.copyOf(points));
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
        JsonNode body = get("matrix/v4", points, axes + "&annotation=distance", false);
        int n = stations.size();
        int elements = n;
        if (UNREACHABLE_CODES.contains(body.path("code").asText(""))) {
            return new Direction(java.util.Collections.nCopies(n, null), elements);
        }
        JsonNode distances = body.path("distances");
        if (!shape(distances, inbound, n)) throw invalid();
        JsonNode durations = body.path("durations");
        if (durations.isMissingNode() || durations.isNull()) {
            JsonNode durationResponse = get("matrix/v4", points, axes + "&annotation=duration", false);
            elements += n;
            if (UNREACHABLE_CODES.contains(durationResponse.path("code").asText(""))) {
                return new Direction(java.util.Collections.nCopies(n, null), elements);
            }
            durations = durationResponse.path("durations");
        }
        if (!shape(durations, inbound, n)) throw invalid();
        List<Leg> legs = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            int row = inbound ? 0 : i;
            int col = inbound ? i : 0;
            JsonNode distance = distances.path(row).path(col), time = durations.path(row).path(col);
            legs.add(distance.isNull() || time.isNull() ? null : new Leg(number(distance, true) / 1000, number(time, true) / 60));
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

    private JsonNode get(String path, List<Point> points, String query, boolean route) {
        if (settings.apiKey() == null || settings.apiKey().isBlank()) {
            throw failure(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        }
        StringBuilder url = new StringBuilder(BASE).append(path).append("?apikey=").append(encode(settings.apiKey()))
                .append("&vehicle=car&points_encoded=false");
        for (Point point : points) url.append("&point=").append(encode(point.latitude() + "," + point.longitude()));
        try {
            var response = http.send(HttpRequest.newBuilder(URI.create(url + query))
                    .timeout(settings.requestTimeout()).GET().build(), HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status == 401 || status == 403 || status == 423) throw failure(ErrorCodes.SUGGESTION_MAP_AUTH, HttpStatus.BAD_GATEWAY);
            if (status == 429 || status == 503) throw failure(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
            if (status == 504) throw failure(ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
            JsonNode node = json.readTree(response.body());
            if (node == null || !node.isObject()) throw invalid();
            String code = node.path("code").asText("");
            if (LIMIT_CODES.contains(code)) throw failure(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
            if (status >= 200 && status < 300 && UNREACHABLE_CODES.contains(code)) {
                if (route) throw failure(ErrorCodes.SUGGESTION_UNREACHABLE, HttpStatus.UNPROCESSABLE_ENTITY);
                return node;
            }
            if (status < 200 || status >= 300 || (!code.equals("OK") && (!route || !code.isEmpty()))) throw invalid();
            return node;
        } catch (HttpTimeoutException e) {
            throw failure(ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw failure(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        } catch (IOException | IllegalArgumentException | tools.jackson.core.JacksonException e) {
            throw invalid();
        }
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
