package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.dto.response.AiResponses.Action;
import com.smart.evcharging.backend.dto.response.AiResponses.ActionType;
import com.smart.evcharging.backend.dto.response.AiResponses.StationPayload;
import com.smart.evcharging.backend.repository.EvKnowledgeRepository;
import com.smart.evcharging.backend.repository.EvKnowledgeRepository.Access;
import com.smart.evcharging.backend.repository.EvKnowledgeRepository.Model;
import com.smart.evcharging.backend.repository.EvKnowledgeRepository.Port;
import com.smart.evcharging.backend.service.StationService;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Configuration(proxyBeanMethods=false)
@RequiredArgsConstructor
class EvKnowledgeTools {
    private enum Operation { DETAILS, COMPARE, COMPATIBILITY, COST, TIME, RANGE }
    private static final BigDecimal ONE = BigDecimal.ONE;
    private static final int COMPARE_LIMIT = 3;
    private static final List<String> CHARGING_INPUTS = List.of(
            "initial_soc","target_soc","price_vnd_per_kwh","charging_type","connector_power_kw");
    private final EvKnowledgeRepository repository;
    private final StationService stations;
    private final ObjectMapper json;
    private final AiSecrets secrets;

    @Bean AiTools.Tool aiEvDetails() {
        return tool("get_vehicle_model_details","Read verified vehicle specs and AC/DC charging capabilities",Operation.DETAILS,"");
    }

    @Bean AiTools.Tool aiEvCompare() {
        return tool("compare_vehicle_models","Compare 2 to 3 catalog names. Include version in each name when known",
                Operation.COMPARE,"vehicle_names");
    }

    @Bean AiTools.Tool aiEvCompatibility() {
        return tool("check_vehicle_station_compatibility","Check vehicle and station. Availability is recorded, not live",
                Operation.COMPATIBILITY,"station_name,previous_station");
    }

    @Bean AiTools.Tool aiEvCost() {
        return tool("estimate_charging_cost","Calculate battery energy and VND cost. SOC is decimal 0 to 1. "
                + "If user asks for energy only, omit price and station. Explicit user price is hypothetical",
                Operation.COST,"initial_soc,target_soc,price_vnd_per_kwh,station_name,previous_station,previous_calculation");
    }

    @Bean AiTools.Tool aiEvTime() {
        return tool("estimate_charging_time","Calculate ideal minutes using decimal SOC. For hypothetical ports supply "
                + "charging_type and connector_power_kw. For specific station ports specify station and connector_code if ambiguous",
                Operation.TIME,"initial_soc,target_soc,charging_type,connector_power_kw,station_name,previous_station,connector_code,connector_standard,previous_calculation");
    }

    @Bean AiTools.Tool aiEvRange() {
        return tool("estimate_remaining_range","Estimate remaining km from current_soc and optional reserve_soc, both decimal 0 to 1",
                Operation.RANGE,"current_soc,reserve_soc");
    }

    private AiTools.Tool tool(String name, String description, Operation operation, String parameters) {
        var schema = json.createObjectNode().put("type","object").put("additionalProperties",false);
        var fields = schema.putObject("properties");
        if (operation != Operation.COMPARE) {
            fields.putObject("vehicle_name").put("type","string").put("description","Catalog name including version");
            fields.putObject("brand").put("type","string");
            fields.putObject("own_vehicle").put("type","boolean").put("description","True for my vehicle, optionally specify nickname or saved result number");
            fields.putObject("nickname").put("type","string");
            fields.putObject("result_number").put("type","integer").put("minimum",1).put("maximum",10);
            fields.putObject("previous_vehicle").put("type","boolean").put("description","Use last verified vehicle only for an explicit follow-up");
        }
        if (!parameters.isBlank()) for (String key : parameters.split(",")) {
            var field = fields.putObject(key);
            if (key.endsWith("_soc")) field.put("type","number").put("minimum",0).put("maximum",1);
            else if (key.equals("vehicle_names")) field.put("type","array").put("minItems",2)
                    .put("maxItems",COMPARE_LIMIT).putObject("items").put("type","string");
            else if (key.equals("previous_station") || key.equals("previous_calculation")) field.put("type","boolean");
            else if (key.equals("connector_power_kw") || key.equals("price_vnd_per_kwh"))
                field.put("type","number").put("minimum",0).put("maximum",1_000_000_000);
            else field.put("type","string");
        }
        return new AiTools.Tool() {
            public AiTools.Declaration declaration() {
                return new AiTools.Declaration(name,description,schema,AiTools.Effect.READ_ONLY,false);
            }
            public void validate(JsonNode args) {
                if (!args.isObject() || args.toString().length()>2500) throw problem("INVALID_INPUT");
                for (var entry : args.properties()) {
                    var value = entry.getValue();
                    var field = fields.path(entry.getKey());
                    boolean valid = switch(field.path("type").asText()) {
                        case "boolean" -> value.isBoolean();
                        case "string" -> validText(value);
                        case "array" -> value.isArray() && value.size()>=2 && value.size()<=COMPARE_LIMIT
                                && value.valueStream().allMatch(EvKnowledgeTools::validText);
                        case "integer", "number" -> value.isNumber() && Double.isFinite(value.asDouble())
                                && (!field.path("type").asText().equals("integer") || value.isIntegralNumber())
                                && value.asDouble()>=field.path("minimum").asDouble()
                                && value.asDouble()<=field.path("maximum").asDouble()
                                && Math.abs((long)value.decimalValue().scale())<=12;
                        default -> false;
                    };
                    if (!valid) throw problem("INVALID_INPUT");
                }
            }
            public void authorize(AiTools.Invocation invocation) {
                if (invocation.session()==null || !repository.driver(invocation.driverId()))
                    throw new CustomBusinessException(ErrorCodes.AI_TOOL_UNAVAILABLE,HttpStatus.FORBIDDEN);
            }
            public AiTools.Result execute(AiTools.Invocation invocation, JsonNode args, CancellationToken token) {
                try {
                    return new AiTools.Result(run(operation,invocation,args,token),List.of());
                } catch (StationAiTools.Unresolved error) {
                    return new AiTools.Result(json.createObjectNode().put("status",error.getMessage()),List.of());
                }
            }
        };
    }

    private ObjectNode run(Operation operation, AiTools.Invocation invocation, JsonNode args, CancellationToken token) {
        var session = invocation.session();
        if (operation==Operation.COMPARE) {
            var models = new ArrayList<ObjectNode>();
            for (JsonNode name : args.path("vehicle_names")) {
                token.check();
                models.add(details(one(repository.models(name.asText().strip(),null,null))));
            }
            return json.createObjectNode().put("status","SUCCESS").set("vehicles",json.valueToTree(models));
        }
        Model model = resolve(invocation,args);
        if (args.path("previous_calculation").asBoolean()) args = previousCalculation(operation,session,(ObjectNode) args);
        token.check();
        if (operation==Operation.DETAILS) return details(model);
        UUID stationId = station(session,args);
        token.check();
        if (operation==Operation.COMPATIBILITY) {
            if (stationId==null) throw problem("STATION_REQUIRED");
            return compatibility(stationId,model,session);
        }
        var result = json.createObjectNode().put("status","SUCCESS").put("estimate",true)
                .put("vehicle_name",label(model)).put("battery_kwh",model.battery());
        if (!EvEstimates.positive(model.battery())) throw problem("BATTERY_CAPACITY_MISSING");
        if (operation==Operation.RANGE) return range(model,args,result);
        var start = decimal(args,"initial_soc");
        var target = decimal(args,"target_soc");
        if (start==null || target==null) throw problem("SOC_REQUIRED");
        if (target.compareTo(start)<=0) throw problem("TARGET_MUST_EXCEED_INITIAL_SOC");
        var energy = EvEstimates.energy(model.battery(),start,target);
        result.put("initial_soc",start).put("target_soc",target).put("energy_required_kwh",energy);
        var estimate = operation==Operation.COST ? cost(stationId,args,result,energy) : time(stationId,model,args,result,energy);
        if ("SUCCESS".equals(estimate.path("status").asText())) rememberCalculation(session,args);
        if (stationId!=null) rememberStation(session,stationId);
        return estimate;
    }

    private Model resolve(AiTools.Invocation invocation, JsonNode args) {
        var session = invocation.session();
        boolean owned = args.path("own_vehicle").asBoolean() || args.has("nickname");
        String name = value(args,"vehicle_name");
        String brand = value(args,"brand");
        var resultLists = session.references;
        if (args.path("previous_vehicle").asBoolean()) {
            if (owned || name!=null || brand!=null || args.has("result_number")) throw problem("INVALID_INPUT");
            var priorOwned = resultLists.get("ev_owned");
            var priorModel = resultLists.get("ev_model");
            if (priorOwned!=null) return one(repository.ownedModels(invocation.driverId(),priorOwned.getFirst(),null,null,null));
            if (priorModel!=null) return one(repository.models(null,null,priorModel.getFirst()));
            throw problem("VEHICLE_REQUIRED");
        }
        UUID id = null;
        if (args.has("result_number")) {
            if (name!=null || brand!=null || args.has("nickname")) throw problem("INVALID_INPUT");
            var candidates = resultLists.getOrDefault(owned ? "vehicles" : "models",List.of());
            int index = args.path("result_number").asInt()-1;
            if (index>=candidates.size()) throw problem("VEHICLE_REQUIRED");
            id = candidates.get(index);
        }
        if (!owned && name==null && brand==null && id==null) throw problem("VEHICLE_REQUIRED");
        var model = owned ? one(repository.ownedModels(invocation.driverId(),id,value(args,"nickname"),name,brand))
                : one(repository.models(name,brand,id));
        boolean sameVehicle = owned
                ? List.of(model.ownedVehicleId()).equals(resultLists.get("ev_owned"))
                : List.of(model.id()).equals(resultLists.get("ev_model"));
        if (!sameVehicle) session.evInputs = json.createObjectNode();
        resultLists.remove("ev_owned");
        resultLists.remove("ev_model");
        if (owned && id!=null) resultLists.put("ev_owned",List.of(id));
        else if (owned) resultLists.put("ev_owned",List.of(model.ownedVehicleId()));
        else resultLists.put("ev_model",List.of(model.id()));
        return model;
    }

    private ObjectNode previousCalculation(Operation operation, StationToolSession session, ObjectNode args) {
        if (!args.path("previous_vehicle").asBoolean() || session.evInputs==null || session.evInputs.isEmpty())
            throw problem("PREVIOUS_CALCULATION_REQUIRED");
        ObjectNode expanded = args.deepCopy();
        boolean explicitStation = args.has("station_name") || args.path("previous_station").asBoolean();
        for (String key : List.of("initial_soc","target_soc")) {
            if (!args.has(key) && session.evInputs.has(key)) expanded.set(key,session.evInputs.get(key));
        }
        if (explicitStation) return expanded;
        if (operation==Operation.COST && !args.has("price_vnd_per_kwh") && session.evInputs.has("price_vnd_per_kwh"))
            expanded.set("price_vnd_per_kwh",session.evInputs.get("price_vnd_per_kwh"));
        if (operation==Operation.TIME) {
            String previousType = value(session.evInputs,"charging_type");
            String currentType = value(args,"charging_type");
            if (previousType!=null && currentType==null && !args.has("connector_power_kw"))
                expanded.put("charging_type",previousType);
            if (!args.has("connector_power_kw") && previousType!=null
                    && (currentType==null || previousType.equalsIgnoreCase(currentType))
                    && session.evInputs.has("connector_power_kw"))
                expanded.set("connector_power_kw",session.evInputs.get("connector_power_kw"));
        }
        return expanded;
    }

    private void rememberCalculation(StationToolSession session, JsonNode args) {
        ObjectNode inputs = session.evInputs == null ? json.createObjectNode() : session.evInputs.deepCopy();
        boolean stationSpecified = args.has("station_name") || args.path("previous_station").asBoolean();
        for (String key : CHARGING_INPUTS) {
            boolean portField = key.equals("charging_type") || key.equals("connector_power_kw");
            if (stationSpecified && portField) inputs.remove(key);
            else if (args.has(key)) inputs.set(key,args.get(key));
        }
        session.evInputs = inputs;
    }

    private ObjectNode details(Model model) {
        var consumption = EvEstimates.consumption(model.consumption(),model.battery(),model.nedc());
        var details = json.createObjectNode().put("status","SUCCESS").put("name",label(model))
                .put("brand",secrets.redact(model.brand())).put("model_and_version",secrets.redact(model.name()))
                .put("catalog_battery_kwh",model.battery()).put("range_nedc_km",model.nedc())
                .put("consumption_kwh_per_km",consumption).put("consumption_source",consumptionSource(model,consumption))
                .put("ac_max_power_kw",model.ac()).put("dc_max_power_kw",model.dc());
        details.set("charging_standards",json.valueToTree(repository.standards(model.id()).stream()
                .map(standard->Map.of("code",secrets.redact(standard.code()),"type",standard.type())).toList()));
        return details;
    }

    private UUID station(StationToolSession session, JsonNode args) {
        String name = value(args,"station_name");
        if (name!=null) {
            var matches = stations.search(new StationFilter(name,null,null,null,null),PageRequest.of(0,2),true);
            if (matches.totalElements()!=1) throw problem(matches.totalElements()==0 ? "STATION_NOT_FOUND" : "AMBIGUOUS_STATION");
            return matches.content().getFirst().id();
        }
        if (!args.path("previous_station").asBoolean()) return null;
        if (session.previous==null || session.previous.referencedStation()==null) throw problem("STATION_REQUIRED");
        return session.previous.referencedStation();
    }

    private ObjectNode compatibility(UUID stationId, Model model, StationToolSession session) {
        var station = stations.detail(stationId).station();
        Access access = repository.access(stationId,model.brandId());
        if (access==null) throw problem("STATION_NOT_FOUND");
        var ports = repository.ports(stationId,model.id()).stream().filter(Port::matches).toList();
        boolean known = !repository.standards(model.id()).isEmpty();
        Boolean allowed = brandAllowed(access);
        long available = ports.stream().filter(port->"available".equals(port.status())).count();
        var answer = json.createObjectNode().put("status","SUCCESS").put("vehicle_name",label(model))
                .put("station_name",secrets.redact(station.name())).put("station_operational",access.operational())
                .put("brand_access_allowed",allowed).put("technically_compatible",known ? !ports.isEmpty() : (Boolean)null)
                .put("availability_is_realtime",false);
        var limitations = answer.putArray("data_limitations");
        if (!known) limitations.add("VEHICLE_CONNECTOR_DATA_MISSING");
        if (allowed==null) limitations.add("ACCESS_POLICY_UNKNOWN");
        if (known) answer.put("compatible_connector_count",ports.size()).put("recorded_available_connector_count",available);
        answer.set("compatible_connector_types",json.valueToTree(ports.stream().map(Port::standard)
                .map(secrets::redact).distinct().limit(30).toList()));
        answer.put("result",!access.operational() ? "STATION_NOT_OPERATIONAL" : Boolean.FALSE.equals(allowed)
                ? "ACCESS_DENIED" : !known || allowed==null ? "UNKNOWN" : ports.isEmpty() ? "INCOMPATIBLE"
                : available==0 ? "NO_RECORDED_AVAILABLE_CONNECTOR" : "COMPATIBLE");
        rememberStation(session,stationId);
        session.actions = List.of(new Action(ActionType.OPEN_STATION_DETAIL,"Xem chi tiết trạm sạc",
                new StationPayload(stationId)));
        return answer;
    }

    private static void rememberStation(StationToolSession session, UUID stationId) {
        var prior = session.previous;
        session.previous = new StationToolSession.Previous(prior==null ? null : prior.filters(),
                prior==null ? null : prior.locationName(),prior!=null && prior.currentLocation(),
                prior==null ? List.of() : prior.stationIds(),stationId);
    }

    static Boolean brandAllowed(Access access) {
        String operator = access.operatorPolicy();
        String station = access.stationPolicy();
        if ("closed".equals(operator) || "closed".equals(station)
                || ("open_to_specific".equals(operator) && !access.inAllowedList())) return false;
        String effective = "inherit".equals(station) ? operator : station;
        if ("open_to_all".equals(effective)) return true;
        return "open_to_specific".equals(effective) ? access.inAllowedList() : null;
    }

    private ObjectNode cost(UUID station, JsonNode args, ObjectNode result, BigDecimal energy) {
        var price = decimal(args,"price_vnd_per_kwh");
        String source = "USER_HYPOTHETICAL";
        if (price==null && station!=null) {
            var details = stations.detail(station).station();
            result.put("station_name",secrets.redact(details.name()));
            price = details.pricePerKwh();
            source = "STATION_CATALOG";
        }
        if (price==null) return result.put("price_status","PRICE_MISSING").put("currency","VND")
                .put("limitation","Battery energy only. Supply a station or a hypothetical price to calculate cost.");
        if (price.signum()<0 || price.compareTo(BigDecimal.valueOf(1_000_000_000))>0)
            throw problem("INVALID_CATALOG_PRICE");
        return result.put("price_vnd_per_kwh",price).put("price_source",source).put("currency","VND")
                .put("estimated_cost_vnd",energy.multiply(price))
                .put("limitation","Battery energy only. Excludes losses and additional fees.");
    }

    private ObjectNode time(UUID station, Model model, JsonNode args, ObjectNode result, BigDecimal energy) {
        String type = value(args,"charging_type");
        if (type!=null) type = type.toUpperCase(Locale.ROOT);
        if (type!=null && !List.of("AC","DC").contains(type)) throw problem("INVALID_CHARGING_TYPE");
        BigDecimal power = decimal(args,"connector_power_kw");
        String code = value(args,"connector_code");
        String standard = value(args,"connector_standard");
        final String current = type;
        if (station!=null) {
            result.put("station_name",secrets.redact(stations.detail(station).station().name()));
            var access = repository.access(station,model.brandId());
            if (access==null) throw problem("STATION_NOT_FOUND");
            if (!access.operational()) throw problem("STATION_NOT_OPERATIONAL");
            if (!Boolean.TRUE.equals(brandAllowed(access))) throw problem(
                    Boolean.FALSE.equals(brandAllowed(access)) ? "ACCESS_DENIED" : "ACCESS_POLICY_UNKNOWN");
            if (repository.standards(model.id()).isEmpty()) throw problem("VEHICLE_CONNECTOR_DATA_MISSING");
            final BigDecimal rated = power;
            var options = repository.ports(station,model.id()).stream().filter(Port::matches)
                    .filter(port->code==null || code.equalsIgnoreCase(port.code()))
                    .filter(port->standard==null || standard.equalsIgnoreCase(port.standard()))
                    .filter(port->current==null || current.equalsIgnoreCase(port.type()))
                    .filter(port->rated==null || (port.power()!=null && rated.compareTo(port.power())==0))
                    .filter(port->EvEstimates.positive(port.power())).toList();
            if (options.isEmpty()) throw problem("NO_COMPATIBLE_CONNECTOR_WITH_POWER");
            Port first = options.getFirst();
            if (options.stream().anyMatch(port->!first.type().equalsIgnoreCase(port.type())
                    || first.power().compareTo(port.power())!=0)) {
                result.put("status","CHOOSE_CONNECTOR");
                result.set("options",json.valueToTree(options.stream().limit(10).map(port->Map.of(
                        "code",secrets.redact(port.code()==null ? "" : port.code()),"standard",secrets.redact(port.standard()),
                        "power_kw",port.power(),"type",port.type())).toList()));
                return result;
            }
            power = first.power();
            type = first.type().toUpperCase(Locale.ROOT);
        } else {
            if (code!=null) throw problem("STATION_REQUIRED");
            if (standard!=null && repository.standards(model.id()).isEmpty()) throw problem("VEHICLE_CONNECTOR_DATA_MISSING");
            if (standard!=null && repository.standards(model.id()).stream().noneMatch(item->
                    standard.equalsIgnoreCase(item.code()) && (current==null || current.equalsIgnoreCase(item.type()))))
                throw problem("INCOMPATIBLE_CONNECTOR");
        }
        if (!EvEstimates.positive(power) || type==null) throw problem("POWER_AND_CHARGING_TYPE_REQUIRED");
        BigDecimal maximum = switch(type) {
            case "AC" -> model.ac();
            case "DC" -> model.dc();
            default -> throw problem("INVALID_CHARGING_TYPE");
        };
        if (!EvEstimates.positive(maximum)) throw problem("VEHICLE_MAX_POWER_MISSING");
        var effective = power.min(maximum);
        return result.put("charging_type",type).put("connector_power_kw",power).put("vehicle_max_power_kw",maximum)
                .put("connector_source",station==null ? "USER_HYPOTHETICAL" : "STATION_CATALOG")
                .put("effective_power_kw",effective).put("ideal_minutes",EvEstimates.minutes(energy,effective))
                .put("limitation","Ideal constant power. Actual time depends on charging curve, temperature, SOC, battery and power sharing. Waiting time excluded.");
    }

    private ObjectNode range(Model model, JsonNode args, ObjectNode result) {
        var current = decimal(args,"current_soc");
        if (current==null) throw problem("SOC_REQUIRED");
        var reserve = decimal(args,"reserve_soc");
        var consumption = EvEstimates.consumption(model.consumption(),model.battery(),model.nedc());
        if (consumption==null) throw problem("ENERGY_CONSUMPTION_MISSING");
        result.put("current_soc",current).put("consumption_kwh_per_km",consumption)
                .put("consumption_source",consumptionSource(model,consumption))
                .put("estimated_range_km",EvEstimates.range(EvEstimates.energy(model.battery(),BigDecimal.ZERO,current),consumption))
                .put("limitation","Real range varies with speed, temperature, load, HVAC, terrain and driving conditions.");
        if (reserve!=null) result.put("reserve_soc",reserve).put("estimated_range_after_reserve_km",
                EvEstimates.range(EvEstimates.energy(model.battery(),reserve,current),consumption));
        return result;
    }

    private String label(Model model) {
        return secrets.redact(model.brand()+" "+model.name());
    }

    private static Model one(List<Model> matches) {
        if (matches.size()!=1) throw problem(matches.isEmpty() ? "VEHICLE_NOT_FOUND" : "AMBIGUOUS_VEHICLE");
        return matches.getFirst();
    }

    private static String consumptionSource(Model model, BigDecimal consumption) {
        if (consumption==null) return "UNAVAILABLE";
        return EvEstimates.positive(model.consumption()) ? "CATALOG" : "ESTIMATED_FROM_NEDC";
    }

    private static boolean validText(JsonNode value) {
        return value.isString() && !value.asText().isBlank() && value.asText().length()<=200 && value.asText().indexOf(0)<0;
    }

    private static String value(JsonNode args, String name) {
        return args.has(name) ? args.path(name).asText().strip() : null;
    }

    private static BigDecimal decimal(JsonNode args, String name) {
        return args.has(name) ? args.path(name).decimalValue() : null;
    }

    private static StationAiTools.Unresolved problem(String status) {
        return new StationAiTools.Unresolved(status);
    }
}
