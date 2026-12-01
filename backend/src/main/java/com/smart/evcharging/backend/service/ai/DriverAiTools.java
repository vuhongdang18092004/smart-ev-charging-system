package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.dto.response.AiResponses.*;
import com.smart.evcharging.backend.service.*;
import com.smart.evcharging.backend.service.ai.AiConfirmationService.*;
import java.util.*;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods=false)
@RequiredArgsConstructor
class DriverAiTools {
    private static final int LIMIT=10;
    private final DriverLibraryService library;
    private final UserVehicleService vehicles;
    private final StationService stations;
    private final AiConfirmationService confirmations;
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final AiSecrets secrets;

    @Bean AiTools.Tool aiFavorites() { return tool("get_favorites","Read favorite stations",null,"page",null); }
    @Bean AiTools.Tool aiVehicles() { return tool("get_my_vehicles","Read personal vehicles; result_number refers to the saved page",null,"page",null); }
    @Bean AiTools.Tool aiModels() { return tool("search_vehicle_models","Search catalog by brand and model name",null,"name",null); }
    @Bean AiTools.Tool aiTrips() { return tool("get_saved_trips","List saved trips; search keyword by origin or destination",null,"name,origin,destination,saved_on,page",null); }
    @Bean AiTools.Tool aiAddFavorite() { return tool("prepare_add_favorite","Prepare adding station by name, result_number or previous_station",Operation.ADD_FAVORITE,"name,result_number,previous_station",null); }
    @Bean AiTools.Tool aiRemoveFavorite() { return tool("prepare_remove_favorite","Prepare removing a favorite station by name or last favorite result number",Operation.REMOVE_FAVORITE,"name,result_number,previous_station",null); }
    @Bean AiTools.Tool aiNewVehicle() { return tool("prepare_add_user_vehicle","Prepare personal vehicle creation. Use name for catalog model or result_number from model search; new_name is optional nickname",Operation.ADD_VEHICLE,"name,new_name,result_number",null); }
    @Bean AiTools.Tool aiUpdateVehicle() { return tool("prepare_update_user_vehicle","Prepare editing an owned vehicle by nickname or last vehicle result number. new_name changes nickname; model_name changes catalog model",Operation.UPDATE_VEHICLE,"name,result_number,new_name,model_name",null); }
    @Bean AiTools.Tool aiDeleteVehicle() { return tool("prepare_delete_user_vehicle","Prepare removing owned vehicle by nickname or result_number",Operation.DELETE_VEHICLE,"name,result_number",null); }
    @Bean AiTools.Tool aiDeleteTrip() { return tool("prepare_delete_saved_trip","Prepare deleting one saved trip by origin/destination search or result_number from previous listing",Operation.DELETE_TRIP,"name,origin,destination,saved_on,result_number",null); }
    @Bean AiTools.Tool aiOpenFavorites() { return tool("open_favorites","Offer the favorites screen",null,"",ActionType.OPEN_FAVORITES); }
    @Bean AiTools.Tool aiOpenVehicles() { return tool("open_my_vehicles","Offer the personal vehicles screen",null,"",ActionType.OPEN_MY_VEHICLES); }
    @Bean AiTools.Tool aiOpenTrips() { return tool("open_saved_trips","Offer the saved trips screen",null,"",ActionType.OPEN_SAVED_TRIPS); }

    private AiTools.Tool tool(String toolName,String description,Operation operation,String parameters,ActionType page) {
        var schema=json.createObjectNode().put("type","object").put("additionalProperties",false);
        var properties=schema.putObject("properties");
        if (!parameters.isEmpty()) for (String field:parameters.split(",")) {
            properties.putObject(field).put("type",field.equals("result_number")||field.equals("page") ? "integer"
                    : field.equals("previous_station") ? "boolean" : "string");
        }
        return new AiTools.Tool() {
            public AiTools.Declaration declaration() {
                return new AiTools.Declaration(toolName,description,schema,operation == null
                        ? AiTools.Effect.READ_ONLY : AiTools.Effect.MUTATION_PROPOSAL,operation!=null);
            }
            public void validate(JsonNode args) {
                if (!args.isObject() || args.toString().length()>1800) throw invalid("INVALID_INPUT");
                for(var arg:args.properties()) {
                    JsonNode value=arg.getValue();
                    boolean valid=switch(properties.path(arg.getKey()).path("type").asText()) {
                        case "string" -> value.isString() && !value.asText().isBlank() && value.asText().length()<=200 && value.asText().indexOf(0)<0;
                        case "integer" -> value.isIntegralNumber() && value.canConvertToInt() && value.asInt()>=0 && value.asInt()<=100;
                        case "boolean" -> value.isBoolean();
                        default -> false;
                    };
                    if(!valid) throw invalid("INVALID_INPUT");
                }
            }
            public void authorize(AiTools.Invocation i) { email(i.driverId()); }
            public AiTools.Result execute(AiTools.Invocation i,JsonNode args,CancellationToken cancellation) {
                var session=i.session();
                if(session==null) throw invalid("UNAVAILABLE");
                if(page!=null) {
                    session.actions=List.of(new Action(page,label(page),new NoPayload()));
                    return result(Map.of("status","SUCCESS"));
                }
                if(operation!=null) {
                    if(session.proposal!=null || confirmations.pending(i.driverId(),session.conversationId).isPresent())
                        return result(Map.of("status","CONFIRMATION_ALREADY_PENDING"));
                    var proposal=proposal(i,args,operation);
                    cancellation.check();
                    session.proposal=proposal;
                    return result(Map.of("status","PROPOSAL_PREPARED","summary",secrets.redact(proposal.summary())));
                }
                return read(i,args,toolName);
            }
        };
    }

    private AiTools.Result read(AiTools.Invocation i,JsonNode args,String tool) {
        int page=args.path("page").asInt(0);
        var session=i.session();
        UUID owner=i.driverId();
        return switch(tool) {
            case "get_favorites" -> {
                var rows=library.favorites(owner,page*LIMIT,LIMIT);
                session.references.put("favorites",rows.stream().map(DriverLibraryService.Favorite::id).toList());
                session.actions=List.of(new Action(ActionType.OPEN_FAVORITES,label(ActionType.OPEN_FAVORITES),new NoPayload()));
                yield listing(rows.stream().map(DriverLibraryService.Favorite::name).toList(),page);
            }
            case "get_my_vehicles" -> {
                var rows=vehicles.list(email(owner),PageRequest.of(page,LIMIT)).content();
                session.references.put("vehicles",rows.stream().map(v->v.id()).toList());
                session.actions=List.of(new Action(ActionType.OPEN_MY_VEHICLES,label(ActionType.OPEN_MY_VEHICLES),new NoPayload()));
                yield listing(rows.stream().map(v->v.name()+" · "+v.vehicleOption().model()).toList(),page);
            }
            case "search_vehicle_models" -> {
                var rows=models(args.path("name").asText(""));
                session.references.put("models",rows.stream().map(Named::id).toList());
                yield listing(rows.stream().map(Named::label).toList(),0);
            }
            default -> {
                var rows=library.trips(owner,tripFilter(args),page*LIMIT,LIMIT);
                session.references.put("trips",rows.stream().map(DriverLibraryService.SavedTrip::id).toList());
                session.actions=List.of(new Action(ActionType.OPEN_SAVED_TRIPS,label(ActionType.OPEN_SAVED_TRIPS),new NoPayload()));
                yield listing(rows.stream().map(DriverAiTools::tripLabel).toList(),page);
            }
        };
    }

    private Proposal proposal(AiTools.Invocation i,JsonNode args,Operation op) {
        UUID owner=i.driverId();
        var context=i.session();
        String name=args.path("name").asText("").strip(), newName=args.path("new_name").asText(null);
        if(newName!=null && newName.strip().length()>100) throw invalid("INVALID_NAME");
        return switch(op) {
            case ADD_FAVORITE,REMOVE_FAVORITE -> {
                UUID station;
                if(args.path("previous_station").asBoolean()) {
                    if(context.previous==null || context.previous.referencedStation()==null) throw invalid("NEED_STATION");
                    station=context.previous.referencedStation();
                } else if(args.has("result_number")) {
                    var fallback=context.previous==null ? List.<UUID>of() : context.previous.stationIds();
                    station=reference(args,op==Operation.ADD_FAVORITE ? fallback : context.references.get("favorites"));
                } else {
                    if(name.isBlank()) throw invalid("NEED_STATION");
                    var matches=stations.search(new StationFilter(name,null,null,null,null),PageRequest.of(0,2),true);
                    if(matches.totalElements()!=1) throw invalid(matches.totalElements()==0 ? "NOT_FOUND" : "AMBIGUOUS_TARGET");
                    station=matches.content().getFirst().id();
                }
                var confirmed=stations.detail(station).station();
                boolean saved=library.isFavorite(owner,station);
                if(op==Operation.ADD_FAVORITE && saved) throw invalid("ALREADY_FAVORITE");
                if(op==Operation.REMOVE_FAVORITE && !saved) throw invalid("NOT_FAVORITE");
                yield new Proposal(op,new Payload(station,null,null,null,null),(op==Operation.ADD_FAVORITE
                        ? "Thêm vào yêu thích: " : "Bỏ yêu thích: ")+confirmed.name()+" · "+confirmed.address());
            }
            case ADD_VEHICLE -> {
                if(!args.has("result_number") && name.isBlank()) throw invalid("NEED_MODEL");
                Named model=args.has("result_number") ? model(reference(args,context.references.get("models"))) : one(models(name));
                yield new Proposal(op,new Payload(null,model.id(),newName,null,null),
                        "Thêm xe "+model.label()+(newName==null ? " (tên mặc định theo mẫu)" : " · Tên xe: "+newName));
            }
            case UPDATE_VEHICLE,DELETE_VEHICLE -> {
                UUID id=args.has("result_number") ? reference(args,context.references.get("vehicles"))
                        : one(namedVehicles(owner,name)).id();
                var old=vehicles.detail(email(owner),id);
                String modelName=args.path("model_name").asText(null);
                if(op==Operation.UPDATE_VEHICLE && newName==null && modelName==null) throw invalid("NEED_CHANGES");
                var newModel=modelName==null ? null : one(models(modelName));
                var model=newModel==null ? old.vehicleInfoId() : newModel.id();
                yield new Proposal(op,new Payload(id,model,newName,old.name(),old.vehicleInfoId()),
                        (op==Operation.DELETE_VEHICLE ? "Xóa xe cá nhân: " : "Cập nhật xe cá nhân: ")+old.name()+" · "+old.vehicleOption().model()
                           +(newName==null ? "" : " → tên "+newName)+(newModel==null ? "" : " → mẫu "+newModel.label()));
            }
            case DELETE_TRIP -> {
                if(!args.has("result_number") && name.isBlank() && !args.has("origin") && !args.has("destination") && !args.has("saved_on")) throw invalid("NEED_TRIP");
                UUID id=args.has("result_number") ? reference(args,context.references.get("trips"))
                        : one(library.trips(owner,tripFilter(args),0,2).stream().map(t->new Named(t.id(),tripLabel(t))).toList()).id();
                yield new Proposal(op,new Payload(id,null,null,null,null),"Xóa hành trình: "+tripLabel(library.trip(owner,id)));
            }
        };
    }

    private static DriverLibraryService.TripFilter tripFilter(JsonNode args) {
        String day=args.path("saved_on").asText(null);
        try {
            return new DriverLibraryService.TripFilter(args.path("name").asText(null),
                    args.path("origin").asText(null),args.path("destination").asText(null),
                    day==null ? null : java.time.LocalDate.parse(day));
        } catch(java.time.format.DateTimeParseException error) {
            throw invalid("INVALID_DATE");
        }
    }

    private List<Named> models(String name) {
        return jdbc.sql("""
            select v.id, b.name || ' ' || v.model as label from vehicles_infor v join brands b on b.id=v.brand_id
            where v.deleted_at is null and strpos(lower(b.name || ' ' || v.model),lower(?))>0
            order by b.name,v.model,v.id limit 10
            """).param(name).query(Named.class).list();
    }
    private Named model(UUID id) {
        return jdbc.sql("""
            select v.id,b.name || ' ' || v.model as label from vehicles_infor v join brands b on b.id=v.brand_id
            where v.id=? and v.deleted_at is null
            """).param(id).query(Named.class).optional().orElseThrow(DriverLibraryService::missing);
    }
    private List<Named> namedVehicles(UUID owner,String name) {
        if(name.isBlank()) throw invalid("NEED_VEHICLE");
        return jdbc.sql("""
            select uv.id,uv.name as label from user_vehicles uv join vehicles_infor v on v.id=uv.vehicle_info_id
            where uv.user_id=? and uv.deleted_at is null and
              (lower(uv.name)=lower(?) or lower(v.model)=lower(?)) limit 2
            """).params(owner,name,name).query(Named.class).list();
    }
    private String email(UUID id) {
        return jdbc.sql("""
            select email from users where id=? and role='driver' and status='active' and email_verified and deleted_at is null
            """).param(id).query(String.class).optional().orElseThrow(DriverLibraryService::missing);
    }
    private static UUID reference(JsonNode args,List<UUID> references) {
        int index=args.path("result_number").asInt()-1;
        if(references==null || index<0 || index>=references.size()) throw invalid("NEED_REFERENCE");
        return references.get(index);
    }
    private static Named one(List<Named> choices) {
        if(choices.size()!=1) throw invalid(choices.isEmpty() ? "NOT_FOUND" : "AMBIGUOUS_TARGET");
        return choices.getFirst();
    }
    private static StationAiTools.Unresolved invalid(String code) { return new StationAiTools.Unresolved(code); }
    private AiTools.Result listing(List<String> labels,int page) { return result(Map.of("status","SUCCESS","entries",labels.stream().map(secrets::redact).toList(),"page",page,"may_have_more",labels.size()==LIMIT)); }
    private AiTools.Result result(Map<String,?> value) { return new AiTools.Result(json.valueToTree(value),List.of()); }
    private static String tripLabel(DriverLibraryService.SavedTrip trip) {
        return trip.origin()+" → "+trip.destination()+" · "+trip.createdAt();
    }
    private static String label(ActionType page) {
        return switch(page) {
            case OPEN_FAVORITES -> "Mở trạm yêu thích";
            case OPEN_MY_VEHICLES -> "Mở xe cá nhân";
            default -> "Mở hành trình đã lưu";
        };
    }
    private record Named(UUID id,String label) {}
}
