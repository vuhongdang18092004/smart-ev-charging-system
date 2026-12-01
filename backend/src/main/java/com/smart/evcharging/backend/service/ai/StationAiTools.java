package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.dto.response.AiResponses.*;
import com.smart.evcharging.backend.dto.response.StationResponse;
import com.smart.evcharging.backend.service.StationService;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import com.smart.evcharging.backend.service.suggestion.VietMapClient;
import jakarta.validation.Validator;
import java.math.BigDecimal;
import java.util.*;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Slf4j
@Configuration(proxyBeanMethods = false)
@RequiredArgsConstructor
class StationAiTools {
    private final StationService stations;
    private final VietMapClient map;
    private final JdbcClient jdbc;
    private final Validator validator;
    private final ObjectMapper json;
    private final AiSecrets secrets;

    @Bean
    AiTools.Tool stationSearchTool() {
        return tool("search_stations", "Find stations using combined filters. Supply only requested fields. "
                + "Set refine=true only for a continuation. Use null to clear retained fields. "
                + "Area is address text, use location_name for geographic radius. Price is VND per kWh.",
                """
                {"type":"object","additionalProperties":false,"properties":{
                    "refine":{"type":"boolean"},"keyword":{"type":["string","null"]},"area":{"type":["string","null"]},
                    "location_name":{"type":["string","null"]},"use_current_location":{"type":"boolean"},
                    "radius_km":{"type":["number","null"]},"limit":{"type":"integer"},
                    "operator_names":{"type":["array","null"],"items":{"type":"string"}},
                    "brand_names":{"type":["array","null"],"items":{"type":"string"}},
                    "connector_codes":{"type":["array","null"],"items":{"type":"string"}},
                    "statuses":{"type":["array","null"],"items":{"type":"string","enum":["open","closed","temporarily_closed","maintenance"]}},
                    "min_power_kw":{"type":["number","null"]},"max_power_kw":{"type":["number","null"]},
                    "min_price_per_kwh":{"type":["number","null"]},"max_price_per_kwh":{"type":["number","null"]},
                    "min_price_exclusive":{"type":"boolean"},"max_price_exclusive":{"type":"boolean"},
                    "available_connector_only":{"type":"boolean"}}}
                """, this::search);
    }

    @Bean
    AiTools.Tool stationDetailTool() {
        return tool("get_station_details", "Look up one station by name, 1-based index of the previous search, "
                + "or previous_station=true. For navigation set navigate=true. Never supply an invented ID.",
                """
                {"type":"object","additionalProperties":false,"properties":{
                    "name":{"type":"string"},"station_id":{"type":"string"},"result_number":{"type":"integer"},
                    "previous_station":{"type":"boolean"},"navigate":{"type":"boolean"}}}
                """, this::detail);
    }

    private JsonNode search(AiTools.Invocation invocation, JsonNode args, CancellationToken cancellation) {
        var session = invocation.session();
        var prior = args.path("refine").asBoolean() ? session.previous : null;
        if (args.path("refine").asBoolean() && prior == null) return status("NO_PREVIOUS_SEARCH");
        var old = prior == null || prior.filters() == null ? new StationFilter(null, null, null, null, null) : prior.filters();
        var location = field(args, "location_name", prior == null ? null : prior.locationName(), JsonNode::asText);
        boolean current = args.has("location_name") && location != null ? false
                : args.path("use_current_location").asBoolean(prior != null && prior.currentLocation());
        if (args.path("use_current_location").asBoolean() && args.hasNonNull("location_name")) return status("AMBIGUOUS_LOCATION");
        if (current) location = null;
        Double radius = field(args, "radius_km", old.radiusKm(), JsonNode::asDouble);
        if (radius != null && (radius < .1 || radius > 50 || !Double.isFinite(radius))) return status("INVALID_RADIUS");
        int limit = args.path("limit").asInt(5);
        if (limit < 1 || limit > 10) return status("INVALID_LIMIT");
        var base = new StationFilter(field(args, "keyword", old.keyword(), JsonNode::asText), null, null, null, null,
                field(args, "area", old.area(), JsonNode::asText),
                field(args, "operator_names", old.operatorIds(), values -> resolve(values, "operator")),
                field(args, "brand_names", old.brandIds(), values -> resolve(values, "brand")),
                field(args, "connector_codes", old.connectorTypeIds(), values -> resolve(values, "connector")),
                field(args, "statuses", old.statuses(), values -> values.valueStream().map(JsonNode::asText).toList()),
                number(args, "min_power_kw", old.minPowerKw()), number(args, "max_power_kw", old.maxPowerKw()),
                number(args, "min_price_per_kwh", old.minPricePerKwh()), number(args, "max_price_per_kwh", old.maxPricePerKwh()),
                priceMode(args, "min", old.minPriceExclusive()), priceMode(args, "max", old.maxPriceExclusive()),
                args.path("available_connector_only").asBoolean(Boolean.TRUE.equals(old.availableConnectorOnly())),
                null, null, null);
        if (!validator.validate(base).isEmpty()) return status("INVALID_FILTER");
        if (outOfOrder(base.minPowerKw(), base.maxPowerKw()) || outOfOrder(base.minPricePerKwh(), base.maxPricePerKwh())
                || base.minPricePerKwh() != null && base.maxPricePerKwh() != null
                    && base.minPricePerKwh().compareTo(base.maxPricePerKwh()) == 0
                    && (base.minPriceExclusive() || base.maxPriceExclusive())) return status("INVALID_RANGE");
        if (!current && location == null && radius != null && args.hasNonNull("radius_km")) return status("LOCATION_REQUIRED");
        cancellation.check();
        Point point = null;
        if (current) {
            point = session.currentPosition;
            if (point == null) return status("CURRENT_LOCATION_REQUIRED");
        } else if (location != null) {
            if (location.isBlank() || location.length() > 200) return status("INVALID_LOCATION");
            if (prior != null && location.equalsIgnoreCase(prior.locationName()) && old.latitude() != null) {
                point = new Point(old.latitude(), old.longitude());
            } else {
                log.debug("AI location resolution requested");
                var result = map.resolvePlace(location, cancellation::check);
                if (result.point() == null) return json.valueToTree(Map.of("status",
                        result.options().isEmpty() ? "LOCATION_NOT_FOUND" : "AMBIGUOUS_LOCATION",
                        "options", result.options().stream().map(secrets::redact).toList()));
                point = result.point();
            }
        }
        StationFilter criteria = point == null ? base : base.withLocation(point.latitude(), point.longitude(), radius == null ? 5.0 : radius);
        cancellation.check();
        var page = stations.search(criteria, PageRequest.of(0, limit), true);
        cancellation.check();
        // GPS coordinates are used for this query only. Reopening the action requires fresh permission and position.
        var stored = current ? criteria.withLocation(null, null, criteria.radiusKm()) : criteria;
        session.previous = new StationToolSession.Previous(stored, location, current,
                page.content().stream().map(StationResponse::id).toList(), null);
        var payload = new SearchPayload(stored, location, current);
        session.actions = List.of(new Action(ActionType.OPEN_STATION_SEARCH, "Xem danh sách trạm sạc", payload),
                new Action(ActionType.OPEN_MAP, "Xem trên bản đồ", payload));
        log.debug("AI station search matched={}", page.totalElements());
        return json.valueToTree(Map.of("status", page.totalElements() == 0 ? "NO_RESULTS" : "SUCCESS",
                "total_count", page.totalElements(), "has_more", page.totalElements() > page.content().size(),
                "stations", page.content().stream().map(s -> Map.of("name", secrets.redact(s.name()),
                        "address", secrets.redact(s.address()))).toList()));
    }

    private JsonNode detail(AiTools.Invocation invocation, JsonNode args, CancellationToken cancellation) {
        var session = invocation.session();
        var prior = session.previous;
        UUID id;
        if (args.hasNonNull("station_id")) {
            try { id = UUID.fromString(args.path("station_id").asText()); }
            catch (IllegalArgumentException ex) { return status("STATION_REFERENCE_REQUIRED"); }
            if (prior == null || !id.equals(prior.referencedStation()) && !prior.stationIds().contains(id)) {
                return status("STATION_REFERENCE_REQUIRED");
            }
        } else if (args.hasNonNull("name")) {
            String name = args.path("name").asText().strip();
            if (name.isBlank() || name.length() > 200) return status("INVALID_FILTER");
            var matches = stations.search(new StationFilter(name, null, null, null, null), PageRequest.of(0, 5), true);
            if (matches.totalElements() == 0) return status("STATION_NOT_FOUND");
            if (matches.totalElements() != 1) {
                var exact = matches.content().stream().filter(s -> s.name().equalsIgnoreCase(name)).toList();
                if (matches.totalElements() != matches.content().size() || exact.size() != 1) {
                    return json.valueToTree(Map.of("status", "AMBIGUOUS_STATION", "matches",
                            matches.content().stream().map(s -> secrets.redact(s.name() + " — " + s.address())).toList()));
                }
                id = exact.getFirst().id();
            } else id = matches.content().getFirst().id();
        } else if (args.hasNonNull("result_number") && prior != null) {
            int index = args.path("result_number").asInt() - 1;
            if (index < 0 || index >= prior.stationIds().size()) return status("STATION_REFERENCE_REQUIRED");
            id = prior.stationIds().get(index);
        } else {
            if (!args.path("previous_station").asBoolean() || prior == null || prior.referencedStation() == null) {
                return status("STATION_REFERENCE_REQUIRED");
            }
            id = prior.referencedStation();
        }
        cancellation.check();
        var detail = stations.detail(id);
        var station = detail.station();
        var operator = jdbc.sql("""
                select u.name, coalesce(p.access_type,'unknown') as access_type from users u
                left join operator_profiles p on p.user_id=u.id
                where u.id=? and u.role='operator' and u.status='active' and u.deleted_at is null
                """).param(station.operatorId()).query((row, index) ->
                    List.of(row.getString("name"), row.getString("access_type"))).optional();
        if (operator.isEmpty()) return status("STATION_NOT_FOUND");
        var portRows = jdbc.sql("""
                select t.code,c.power_kw,c.status from connectors c join connector_types t on t.id=c.connector_type_id
                where c.station_id=? and t.is_active order by c.id limit 15
                """).param(id).query((row, index) -> {
                    var port = json.createObjectNode().put("standard", row.getString("code")).put("status", row.getString("status"));
                    port.put("rated_power_kw", row.getBigDecimal("power_kw"));
                    return port;
                }).list();
        var counts = jdbc.sql("""
                select count(*) as total, count(*) filter (where c.status='available') as available
                from connectors c join connector_types t on t.id=c.connector_type_id where c.station_id=? and t.is_active
                """).param(id).query((row, index) -> List.of(row.getLong("total"), row.getLong("available"))).single();
        var allowedBrands = jdbc.sql("""
                select b.name from operator_allowed_brands a join brands b on b.id=a.brand_id
                where a.operator_id=? order by b.name,b.id limit 10
                """).param(station.operatorId()).query(String.class).list().stream().map(secrets::redact).toList();
        cancellation.check();
        boolean navigate = args.path("navigate").asBoolean();
        session.actions = List.of(new Action(navigate ? ActionType.OPEN_NAVIGATION : ActionType.OPEN_STATION_DETAIL,
                navigate ? "Dẫn đường đến trạm" : "Xem chi tiết trạm sạc", new StationPayload(id)));
        session.previous = new StationToolSession.Previous(prior == null ? null : prior.filters(),
                prior == null ? null : prior.locationName(), prior != null && prior.currentLocation(),
                prior == null ? List.of() : prior.stationIds(), id);
        var answer = json.createObjectNode().put("status", "SUCCESS").put("name", secrets.redact(station.name()))
                .put("address", secrets.redact(station.address())).put("operator", secrets.redact(operator.get().getFirst()))
                .put("operational_status", station.status()).put("station_policy", station.accessType())
                .put("operator_policy", operator.get().getLast()).put("price_vnd_per_kwh", station.pricePerKwh())
                .put("connector_count", counts.getFirst()).put("available_connector_count", counts.getLast());
        answer.set("connectors", json.valueToTree(portRows));
        answer.set("operator_allowed_brands", json.valueToTree(allowedBrands));
        return answer;
    }

    private List<UUID> resolve(JsonNode names, String type) {
        String sql = switch (type) {
            case "operator" -> "select id from users where role='operator' and status='active' and deleted_at is null and lower(trim(name))=?";
            case "brand" -> "select id from brands where lower(trim(name))=?";
            default -> """
                select id from connector_types where is_active and
                  (regexp_replace(lower(code),'[^a-z0-9]','','g')=? or regexp_replace(lower(name),'[^a-z0-9]','','g')=?)
                """;
        };
        var ids = new LinkedHashSet<UUID>();
        for (JsonNode name : names) {
            String key = name.asText().strip().toLowerCase(Locale.ROOT);
            var match = type.equals("connector")
                    ? jdbc.sql(sql + " limit 2").params(key.replaceAll("[^a-z0-9]", ""), key.replaceAll("[^a-z0-9]", "")).query(UUID.class).list()
                    : jdbc.sql(sql + " limit 2").param(key).query(UUID.class).list();
            if (match.size() != 1) throw new Unresolved((match.isEmpty() ? "UNKNOWN_" : "AMBIGUOUS_") + type.toUpperCase(Locale.ROOT));
            ids.add(match.getFirst());
        }
        return List.copyOf(ids);
    }

    private AiTools.Tool tool(String name, String description, String schema, Handler handler) {
        JsonNode spec = json.readTree(schema);
        return new AiTools.Tool() {
            public AiTools.Declaration declaration() { return new AiTools.Declaration(name, description, spec, AiTools.Effect.READ_ONLY, false); }
            public void validate(JsonNode args) {
                if (!args.isObject() || args.toString().length() > 6000) throw new Unresolved("INVALID_FILTER");
                for (var property : args.properties()) {
                    JsonNode expected = spec.path("properties").path(property.getKey());
                    var value = property.getValue();
                    var type = expected.path("type");
                    if (expected.isMissingNode() || !(type.isArray()
                            ? type.valueStream().anyMatch(node -> validType(value, node.asText())) : validType(value, type.asText()))) {
                        throw new Unresolved("INVALID_FILTER");
                    }
                    if (value.isArray() && (value.size() > 10 || value.valueStream().anyMatch(item -> !validType(item, "string")))) {
                        throw new Unresolved("INVALID_FILTER");
                    }
                }
            }
            public void authorize(AiTools.Invocation invocation) {
                if (invocation.session() == null || invocation.driverId() == null || !jdbc.sql("""
                        select exists(select 1 from users where id=? and role='driver' and status='active'
                            and email_verified and deleted_at is null)
                        """).param(invocation.driverId()).query(Boolean.class).single()) {
                    throw new CustomBusinessException(ErrorCodes.AI_FORBIDDEN, HttpStatus.FORBIDDEN);
                }
            }
            public AiTools.Result execute(AiTools.Invocation invocation, JsonNode args, CancellationToken cancellation) {
                return new AiTools.Result(handler.apply(invocation, args, cancellation), List.of());
            }
        };
    }

    private static boolean validType(JsonNode value, String type) {
        return switch (type) {
            case "string" -> value.isString() && !value.asText().isBlank() && value.asText().length() <= 200
                    && value.asText().indexOf(0) < 0;
            case "boolean" -> value.isBoolean();
            case "integer" -> value.isIntegralNumber() && value.canConvertToInt();
            case "number" -> value.isNumber() && Double.isFinite(value.asDouble());
            case "array" -> value.isArray();
            case "null" -> value.isNull();
            default -> false;
        };
    }

    private static boolean outOfOrder(BigDecimal min, BigDecimal max) {
        return min != null && max != null && min.compareTo(max) > 0;
    }
    private static <T> T field(JsonNode args, String field, T fallback, Function<JsonNode, T> parse) {
        return args.has(field) ? args.get(field).isNull() ? null : parse.apply(args.get(field)) : fallback;
    }
    private static BigDecimal number(JsonNode args, String field, BigDecimal fallback) {
        return field(args, field, fallback, JsonNode::decimalValue);
    }
    private static boolean priceMode(JsonNode args, String side, Boolean old) {
        return args.path(side + "_price_exclusive").asBoolean(
                !args.has(side + "_price_per_kwh") && Boolean.TRUE.equals(old));
    }
    private JsonNode status(String code) { return json.createObjectNode().put("status", code); }
    static final class Unresolved extends RuntimeException {
        Unresolved(String code) { super(code); }
    }
    private interface Handler { JsonNode apply(AiTools.Invocation call, JsonNode args, CancellationToken cancellation); }
}
