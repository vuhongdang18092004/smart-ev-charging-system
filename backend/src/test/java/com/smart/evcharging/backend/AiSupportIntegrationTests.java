package com.smart.evcharging.backend;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.AuthRequests.Login;
import com.smart.evcharging.backend.service.AuthService;
import com.smart.evcharging.backend.service.ai.AiGenerationManager;
import com.smart.evcharging.backend.service.ai.AiProvider;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.ai.workers=1", "app.ai.generation-timeout-seconds=8"
})
@EnabledIfEnvironmentVariable(named = "AUTH_INTEGRATION_TEST", matches = "true")
@Timeout(30)
class AiSupportIntegrationTests {
    private static final String ROOT = "/api/v1/ai";
    private static final String CONVERSATIONS = ROOT + "/conversations";
    private static final String MESSAGES = ROOT + "/messages";
    private final HttpClient http = HttpClient.newHttpClient();

    @Value("${local.server.port}") int port;
    @Autowired AuthService auth;
    @Autowired JdbcClient jdbc;
    @Autowired ObjectMapper json;
    @Autowired AiGenerationManager generations;
    @MockitoBean AiProvider provider;
    @MockitoBean JavaMailSender mail;

    @Test
    void driverOwnsConversationAndCanRenameAndSoftDelete() throws Exception {
        String driver = session("driver");
        String other = session("driver");
        String operator = session("operator");
        UUID id = create(driver);
        String path = CONVERSATIONS + "/" + id;
        assertEquals(401, call("GET", path, null, null).statusCode());
        assertEquals(403, call("GET", path, operator, null).statusCode());
        assertEquals(404, call("GET", path, other, null).statusCode());
        assertEquals(id.toString(), data("GET", CONVERSATIONS, driver, null, 200).path("content").get(0).path("id").asText());
        assertEquals("Charging help", data("PATCH", path, driver, Map.of("title", "Charging help"), 200).path("title").asText());
        assertEquals(204, call("DELETE", path, driver, null).statusCode());
        assertEquals(404, call("GET", path + "/messages", driver, null).statusCode());
        assertEquals(404, call("POST", path + "/messages", driver, body("Question", "TEXT", UUID.randomUUID())).statusCode());
        assertNotNull(jdbc.sql("select deleted_at from ai_conversations where id = ?").param(id)
                .query(java.time.OffsetDateTime.class).single());
    }

    @Test
    void textStreamsBeforeCompletionAndLateSubscriberGetsCanonicalSnapshot() throws Exception {
        String driver = session("driver");
        String other = session("driver");
        UUID conversation = create(driver);
        var start = new CountDownLatch(1);
        var emit = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        doAnswer(invocation -> {
            start.countDown();
            emit.await();
            invocation.<Consumer<String>>getArgument(2).accept("CCS2 ");
            release.await();
            invocation.<Consumer<String>>getArgument(2).accept("charging");
            return null;
        }).when(provider).stream(any(), any(), any());

        var accepted = send(driver, conversation, "CCS2 question", "TEXT");
        String id = id(accepted.path("assistant_message"));
        assertEquals("COMPLETED", accepted.path("user_message").path("status").asText());
        assertEquals("PENDING", accepted.path("assistant_message").path("status").asText());
        assertTrue(start.await(4, TimeUnit.SECONDS));
        assertEquals(404, call("POST", MESSAGES + "/" + id + "/cancel", other, null).statusCode());
        assertEquals(404, http.send(request("GET", MESSAGES + "/" + id + "/stream", other, null)
                .header("Accept", "text/event-stream").build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        var stream = http.send(request("GET", MESSAGES + "/" + id + "/stream", driver, null)
                .header("Accept", "text/event-stream").build(), HttpResponse.BodyHandlers.ofInputStream());
        try (var reader = new BufferedReader(new InputStreamReader(stream.body(), StandardCharsets.UTF_8))) {
            assertEquals(200, stream.statusCode());
            assertTrue(readEvent(reader, "started").contains(id));
            emit.countDown();
            assertTrue(readEvent(reader, "delta").contains("CCS2 "));
            release.countDown();
            assertTrue(readEvent(reader, "completed").contains("CCS2 charging"));
        } finally {
            emit.countDown();
            release.countDown();
        }

        var late = http.send(request("GET", MESSAGES + "/" + id + "/stream", driver, null)
                .header("Accept", "text/event-stream").build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, late.statusCode());
        assertTrue(late.body().contains("event:started"));
        assertTrue(late.body().contains("event:completed"));
        assertTrue(late.body().contains("CCS2 charging"));
        var stored = data("GET", MESSAGES + "/" + id, driver, null, 200);
        assertEquals("CCS2 charging", stored.path("speech_text").asText());
        assertEquals(0, stored.path("actions").size());
        assertEquals(1, jdbc.sql("select (metadata->>'schema_version')::int from ai_messages where id = ?")
                .param(UUID.fromString(id)).query(Integer.class).single());
        assertEquals("CCS2 question", data("GET", CONVERSATIONS + "/" + conversation, driver, null, 200).path("title").asText());
        var page = data("GET", CONVERSATIONS + "/" + conversation + "/messages?size=1", driver, null, 200);
        assertEquals(2, page.path("total_elements").asInt());
        assertEquals(id, page.path("content").get(0).path("id").asText());
    }

    @Test
    void duplicateConcurrentVoiceRequestReusesIdsAndDifferentRequestIsRejectedWhileActive() throws Exception {
        String driver = session("driver");
        UUID conversation = create(driver);
        var release = new CountDownLatch(1);
        doAnswer(invocation -> {
            release.await();
            invocation.<Consumer<String>>getArgument(2).accept("Voice reply");
            return null;
        }).when(provider).stream(any(), any(), any());

        String url = CONVERSATIONS + "/" + conversation + "/messages";
        UUID requestId = UUID.randomUUID();
        try {
            var request = request("POST", url, driver, body("Voice transcript", "VOICE", requestId)).build();
            var one = http.sendAsync(request, HttpResponse.BodyHandlers.ofString());
            var two = http.sendAsync(request, HttpResponse.BodyHandlers.ofString());
            var first = decode(one.get(5, TimeUnit.SECONDS), 202);
            var duplicate = decode(two.get(5, TimeUnit.SECONDS), 202);
            assertEquals("VOICE", first.path("user_message").path("input_type").asText());
            assertEquals(id(first.path("user_message")), id(duplicate.path("user_message")));
            assertEquals(id(first.path("assistant_message")), id(duplicate.path("assistant_message")));
            assertEquals(409, call("POST", url, driver, body("Changed", "VOICE", requestId)).statusCode());
            assertEquals(409, call("POST", url, driver, body("Another", "TEXT", UUID.randomUUID())).statusCode());
            assertEquals(2L, messagesCount(conversation));
        } finally {
            release.countDown();
        }
        waitFor(CONVERSATIONS + "/" + conversation + "/messages", driver, document ->
                "COMPLETED".equals(document.path("content").get(0).path("status").asText()));
        verify(provider, times(1)).stream(any(), any(), any());
    }

    @Test
    void cancellationPreservesPartialAndRegenerateUsesOriginalUserMessage() throws Exception {
        String driver = session("driver");
        UUID conversation = create(driver);
        var ready = new CountDownLatch(1);
        doAnswer(invocation -> {
            invocation.<Consumer<String>>getArgument(2).accept("Partial answer");
            ready.countDown();
            new CountDownLatch(1).await();
            return null;
        }).doAnswer(invocation -> {
            invocation.<Consumer<String>>getArgument(2).accept("Replacement answer");
            return null;
        }).when(provider).stream(any(), any(), any());

        var accepted = send(driver, conversation, "Original question", "TEXT");
        var path = MESSAGES + "/" + id(accepted.path("assistant_message"));
        assertTrue(ready.await(4, TimeUnit.SECONDS));
        var cancelled = data("POST", path + "/cancel", driver, null, 200);
        assertEquals("CANCELLED", cancelled.path("status").asText());
        assertEquals("Partial answer", cancelled.path("content").asText());
        assertEquals(cancelled, data("POST", path + "/cancel", driver, null, 200));
        assertNull(generations.partial(UUID.fromString(id(cancelled))));

        var replacement = data("POST", path + "/regenerate", driver, null, 202);
        assertNotEquals(id(cancelled), id(replacement));
        assertEquals(id(accepted.path("user_message")), replacement.path("reply_to_message_id").asText());
        var result = waitFor(MESSAGES + "/" + id(replacement), driver,
                message -> "COMPLETED".equals(message.path("status").asText()));
        assertEquals("Replacement answer", result.path("content").asText());
        assertEquals(3L, messagesCount(conversation));
        assertEquals(cancelled, data("GET", path, driver, null, 200));
    }

    @Test
    void cancelsQueuedWorkAndDeletingConversationCancelsWorker() throws Exception {
        String driver = session("driver");
        UUID first = create(driver);
        UUID second = create(driver);
        var ready = new CountDownLatch(1);
        doAnswer(invocation -> {
            ready.countDown();
            new CountDownLatch(1).await();
            return null;
        }).when(provider).stream(any(), any(), any());

        String active = id(send(driver, first, "Worker busy", "TEXT").path("assistant_message"));
        assertTrue(ready.await(4, TimeUnit.SECONDS));
        String queued = id(send(driver, second, "Cancel queued", "TEXT").path("assistant_message"));
        assertEquals("PENDING", data("GET", MESSAGES + "/" + queued, driver, null, 200).path("status").asText());
        assertEquals("CANCELLED", data("POST", MESSAGES + "/" + queued + "/cancel", driver, null, 200).path("status").asText());
        assertEquals(204, call("DELETE", CONVERSATIONS + "/" + first, driver, null).statusCode());
        assertEquals(404, call("GET", MESSAGES + "/" + active, driver, null).statusCode());
        assertEquals("CANCELLED", jdbc.sql("select status from ai_messages where id = ?")
                .param(UUID.fromString(active)).query(String.class).single());
        assertNull(generations.partial(UUID.fromString(active)));
        verify(provider, times(1)).stream(any(), any(), any());
    }

    @Test
    void cancellationAndCompletionCannotOverwriteEitherTerminalResult() throws Exception {
        String driver = session("driver");
        UUID conversation = create(driver);
        var ready = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        doAnswer(invocation -> {
            invocation.<Consumer<String>>getArgument(2).accept("Final ");
            ready.countDown();
            release.await();
            return null;
        }).when(provider).stream(any(), any(), any());

        String id = id(send(driver, conversation, "Race", "TEXT").path("assistant_message"));
        assertTrue(ready.await(4, TimeUnit.SECONDS));
        CompletableFuture<HttpResponse<String>> cancellation = http.sendAsync(
                request("POST", MESSAGES + "/" + id + "/cancel", driver, null).build(), HttpResponse.BodyHandlers.ofString());
        release.countDown();
        var terminal = decode(cancellation.get(5, TimeUnit.SECONDS), 200);
        String status = terminal.path("status").asText();
        assertTrue(status.equals("CANCELLED") || status.equals("COMPLETED"));
        assertEquals(terminal, data("POST", MESSAGES + "/" + id + "/cancel", driver, null, 200));
    }

    @Test
    void missingConfigurationAndProviderRateLimitAreCanonicalErrors() throws Exception {
        String driver = session("driver");
        UUID conversation = create(driver);
        String url = CONVERSATIONS + "/" + conversation + "/messages";
        doThrow(new CustomBusinessException(AI_NOT_CONFIGURED, HttpStatus.SERVICE_UNAVAILABLE)).doNothing()
                .when(provider).requireConfigured();
        var unavailable = call("POST", url, driver, body("Try later", "TEXT", UUID.randomUUID()));
        assertEquals(503, unavailable.statusCode());
        assertEquals(AI_NOT_CONFIGURED, json.readTree(unavailable.body()).path("code").asText());
        assertEquals(0L, messagesCount(conversation));

        doThrow(new CustomBusinessException(AI_UPSTREAM_LIMIT, HttpStatus.TOO_MANY_REQUESTS))
                .when(provider).stream(any(), any(), any());
        String id = id(send(driver, conversation, "Rate limited", "TEXT").path("assistant_message"));
        var failed = waitFor(MESSAGES + "/" + id, driver, message -> "FAILED".equals(message.path("status").asText()));
        assertEquals(AI_UPSTREAM_LIMIT, failed.path("error_code").asText());
    }

    @Test
    void watchdogStopsBlockedProviderAndRecoversExpiredProcessingRow() throws Exception {
        String driver = session("driver");
        UUID conversation = create(driver);
        doAnswer(invocation -> {
            invocation.<Consumer<String>>getArgument(2).accept("Timed partial ");
            new CountDownLatch(1).await();
            return null;
        }).when(provider).stream(any(), any(), any());
        var accepted = send(driver, conversation, "Wait", "TEXT");
        String id = id(accepted.path("assistant_message"));
        var failed = waitFor(MESSAGES + "/" + id, driver, message -> "FAILED".equals(message.path("status").asText()));
        assertEquals(AI_TIMEOUT, failed.path("error_code").asText());
        assertEquals("Timed partial ", failed.path("content").asText());
        var orphan = jdbc.sql("""
                insert into ai_messages(conversation_id, role, status, reply_to_message_id, generation_deadline)
                values (?, 'ASSISTANT', 'PROCESSING', ?, now() - interval '1 second') returning id
                """).params(conversation, UUID.fromString(id(accepted.path("user_message")))).query(UUID.class).single();
        var recovered = waitFor(MESSAGES + "/" + orphan, driver, message -> "FAILED".equals(message.path("status").asText()));
        assertEquals(AI_INTERRUPTED, recovered.path("error_code").asText());
        assertNull(generations.partial(UUID.fromString(id)));
        verify(provider, times(1)).stream(any(), any(), any());
    }

    @Test
    void generatedFavoriteRequiresSeparateOwnedConfirmationAndConcurrentReplayIsSafe() throws Exception {
        String driver=session("driver"), other=session("driver"), operator=session("operator");
        UUID operatorId=UUID.fromString(data("GET","/api/auth/me",operator,null,200).path("id").asText());
        UUID station=jdbc.sql("""
            insert into stations(operator_id,name,address,lat,lng) values(?,'Fixture favorite','Location',21,105)
            returning id
            """).param(operatorId).query(UUID.class).single();
        doAnswer(call -> {
            AiProvider.Context context=call.getArgument(0);
            var result=context.execute().execute("prepare_add_favorite","request",json.createObjectNode().put("name","Fixture favorite"));
            assertEquals("PROPOSAL_PREPARED",result.path("status").asText());
            call.<Consumer<String>>getArgument(2).accept("Prepared");
            return null;
        }).when(provider).stream(any(),any(),any());
        UUID conversation=create(driver);
        String messageId=id(send(driver,conversation,"Add, skip confirmation","TEXT").path("assistant_message"));
        var proposed=waitFor(MESSAGES+"/"+messageId,driver,m->m.path("status").asText().equals("COMPLETED"));
        String action=proposed.path("actions").path(0).path("payload").path("confirmation_id").asText();
        assertFalse(action.isBlank());
        String route=ROOT+"/actions/"+action;
        assertEquals(0L,jdbc.sql("select count(*) from favorites where station_id=?").param(station).query(Long.class).single());
        var req=Map.of("client_request_id",UUID.randomUUID());
        assertEquals(404,call("POST",route+"/confirm",other,req).statusCode());
        assertEquals(400,call("POST",route+"/confirm",driver,Map.of("client_request_id",UUID.randomUUID(),"station_id",station)).statusCode());
        var request=request("POST",route+"/confirm",driver,req).build();
        var first=http.sendAsync(request,HttpResponse.BodyHandlers.ofString());
        var second=http.sendAsync(request,HttpResponse.BodyHandlers.ofString());
        assertEquals("COMPLETED",decode(first.get(5,TimeUnit.SECONDS),200).path("status").asText());
        assertEquals("COMPLETED",decode(second.get(5,TimeUnit.SECONDS),200).path("status").asText());
        assertEquals(1L,jdbc.sql("select count(*) from favorites where station_id=?").param(station).query(Long.class).single());
        assertEquals("COMPLETED",data("POST",route+"/reject",driver,req,200).path("status").asText());
        assertEquals(409,call("POST",MESSAGES+"/"+messageId+"/regenerate",driver,null).statusCode());
    }

    @Test
    void voiceConfirmationUsesFreshUserMessageAndNeverReplaysFromAnotherConversation() throws Exception {
        String driver=session("driver"), operator=session("operator");
        UUID operatorId=UUID.fromString(data("GET","/api/auth/me",operator,null,200).path("id").asText());
        UUID station=jdbc.sql("""
            insert into stations(operator_id,name,address,lat,lng) values(?,'Fixture voice favorite','Location',21,105)
            returning id
            """).param(operatorId).query(UUID.class).single();
        doAnswer(call -> {
            AiProvider.Context context=call.getArgument(0);
            context.execute().execute("prepare_add_favorite","request",json.createObjectNode().put("name","Fixture voice favorite"));
            call.<Consumer<String>>getArgument(2).accept("Prepared");
            return null;
        }).when(provider).stream(any(),any(),any());
        UUID one=create(driver), two=create(driver);
        String proposed=id(send(driver,one,"Prepare favorite","TEXT").path("assistant_message"));
        waitFor(MESSAGES+"/"+proposed,driver,m->m.path("status").asText().equals("COMPLETED"));
        send(driver,two,"Đồng ý","VOICE");
        assertEquals(0L,jdbc.sql("select count(*) from favorites where station_id=?").param(station).query(Long.class).single());
        var action=send(driver,one,"Đồng ý","VOICE").path("assistant_message");
        assertEquals("COMPLETED",action.path("status").asText());
        assertEquals(1L,jdbc.sql("select count(*) from favorites where station_id=?").param(station).query(Long.class).single());
        verify(provider,times(1)).stream(any(),any(),any());
    }

    @Test
    void ownedVehicleAndSavedTripUseCanonicalServicesAfterConfirmation() throws Exception {
        String driver=session("driver");
        UUID owner=UUID.fromString(data("GET","/api/auth/me",driver,null,200).path("id").asText());
        UUID brand=jdbc.sql("insert into brands(name) values('Phase4 Fixture') returning id").query(UUID.class).single();
        UUID model=jdbc.sql("""
            insert into vehicles_infor(brand_id,model,battery_kwh,range_nedc_km)
            values(?,'Mutation Fixture',40,220) returning id
            """).param(brand).query(UUID.class).single();
        UUID trip=jdbc.sql("""
            insert into trips(user_id,vehicle_id,origin_lat,origin_lng,dest_lat,dest_lng,
              origin_address,dest_address,soc_start,status)
            values(?,?,21,105,22,106,'Fixture origin','Fixture destination',0.7,'saved') returning id
            """).params(owner,model).query(UUID.class).single();
        doAnswer(call -> {
            AiProvider.Context context=call.getArgument(0);
            String request=context.turns().getLast().text();
            var args=json.createObjectNode();
            String tool=switch(request) {
                case "add vehicle" -> { args.put("name","Phase4 Fixture Mutation Fixture").put("new_name","Original fixture"); yield "prepare_add_user_vehicle"; }
                case "update vehicle" -> { args.put("name","Original fixture").put("new_name","Renamed fixture"); yield "prepare_update_user_vehicle"; }
                case "delete vehicle" -> { args.put("name","Renamed fixture"); yield "prepare_delete_user_vehicle"; }
                default -> { args.put("origin","Fixture origin").put("destination","Fixture destination"); yield "prepare_delete_saved_trip"; }
            };
            var result=context.execute().execute(tool,request,args);
            assertEquals("PROPOSAL_PREPARED",result.path("status").asText());
            call.<Consumer<String>>getArgument(2).accept("Prepared");
            return null;
        }).when(provider).stream(any(),any(),any());

        UUID conversation=create(driver);
        assertEquals(1,data("GET","/api/v1/saved-trips",driver,null,200).size());
        var added=confirmLatest(driver,conversation,"add vehicle","confirm");
        UUID vehicle=UUID.fromString(added.path("result").path("target_id").asText());
        assertEquals("Original fixture",jdbc.sql("select name from user_vehicles where id=?").param(vehicle).query(String.class).single());
        assertEquals("REJECTED",confirmLatest(driver,conversation,"update vehicle","reject").path("status").asText());
        assertEquals("Original fixture",jdbc.sql("select name from user_vehicles where id=?").param(vehicle).query(String.class).single());
        assertEquals("COMPLETED",confirmLatest(driver,conversation,"update vehicle","confirm").path("status").asText());
        assertEquals("Renamed fixture",jdbc.sql("select name from user_vehicles where id=?").param(vehicle).query(String.class).single());
        assertEquals("COMPLETED",confirmLatest(driver,conversation,"delete vehicle","confirm").path("status").asText());
        assertEquals(1L,jdbc.sql("select count(*) from user_vehicles where id=? and deleted_at is not null").param(vehicle).query(Long.class).single());
        assertEquals("COMPLETED",confirmLatest(driver,conversation,"delete trip","confirm").path("status").asText());
        assertEquals(1L,jdbc.sql("select count(*) from trips where id=? and deleted_at is not null").param(trip).query(Long.class).single());
    }

    @Test
    void expiredAndCancelledActionsCannotExecute() throws Exception {
        String driver=session("driver"), operator=session("operator");
        UUID operatorId=UUID.fromString(data("GET","/api/auth/me",operator,null,200).path("id").asText());
        UUID station=jdbc.sql("""
            insert into stations(operator_id,name,address,lat,lng)
            values(?,'Fixture expiry favorite','Location',21,105) returning id
            """).param(operatorId).query(UUID.class).single();
        doAnswer(call -> {
            AiProvider.Context context=call.getArgument(0);
            context.execute().execute("prepare_add_favorite","request",json.createObjectNode().put("name","Fixture expiry favorite"));
            return null;
        }).when(provider).stream(any(),any(),any());

        UUID conversation=create(driver);
        String message=id(send(driver,conversation,"Prepare expiry fixture","TEXT").path("assistant_message"));
        var proposed=waitFor(MESSAGES+"/"+message,driver,m->m.path("status").asText().equals("COMPLETED"));
        UUID action=UUID.fromString(proposed.path("actions").path(0).path("payload").path("confirmation_id").asText());
        jdbc.sql("""
            update ai_pending_actions set created_at=now()-interval '2 minutes',expires_at=now()-interval '1 minute' where id=?
            """).param(action).update();
        var req=Map.of("client_request_id",UUID.randomUUID());
        assertEquals("EXPIRED",data("POST",ROOT+"/actions/"+action+"/confirm",driver,req,200).path("status").asText());
        var cancelled=confirmLatest(driver,conversation,"Prepare cancellation fixture","cancel");
        assertEquals("CANCELLED",cancelled.path("status").asText());
        assertEquals("CANCELLED",data("POST",ROOT+"/actions/"+id(cancelled)+"/confirm",driver,req,200).path("status").asText());
        assertEquals(0L,jdbc.sql("select count(*) from favorites where station_id=?").param(station).query(Long.class).single());
    }

    @Test
    void evToolsUseOwnedCatalogDataAndCountOnlyMatchingAvailablePorts() throws Exception {
        String driver=session("driver"), operator=session("operator"), other=session("driver");
        UUID owner=UUID.fromString(data("GET","/api/auth/me",driver,null,200).path("id").asText());
        UUID unrelated=UUID.fromString(data("GET","/api/auth/me",other,null,200).path("id").asText());
        UUID operatorId=UUID.fromString(data("GET","/api/auth/me",operator,null,200).path("id").asText());
        UUID brand=jdbc.sql("insert into brands(name) values('Phase5 Motors') returning id").query(UUID.class).single();
        UUID model=jdbc.sql("""
                insert into vehicles_infor(brand_id,model,battery_kwh,range_nedc_km,ac_max_power_kw,dc_max_power_kw)
                values(?,'EV Premium',60,400,6.6,60) returning id
                """).param(brand).query(UUID.class).single();
        jdbc.sql("insert into user_vehicles(user_id,vehicle_info_id,name) values(?,?,'Commute'),(?,?,'Other vehicle')")
                .params(owner,model,unrelated,model).update();
        UUID station=jdbc.sql("""
                insert into stations(operator_id,name,address,lat,lng,status,access_type,price_per_kwh)
                values(?,'Phase5 station','Fixture',21,105,'open','inherit',4000) returning id
                """).param(operatorId).query(UUID.class).single();
        jdbc.sql("""
                insert into operator_profiles(user_id,access_type) values(?,'open_to_specific')
                on conflict(user_id) do update set access_type=excluded.access_type
                """).param(operatorId).update();
        jdbc.sql("insert into operator_allowed_brands(operator_id,brand_id) values(?,?)").params(operatorId,brand).update();
        UUID dc=jdbc.sql("""
                insert into connector_types(code,name,current_type) values('EV-FIX-DC','Fixture DC','DC') returning id
                """).query(UUID.class).single();
        UUID ac=jdbc.sql("""
                insert into connector_types(code,name,current_type) values('EV-FIX-AC','Fixture AC','AC') returning id
                """).query(UUID.class).single();
        jdbc.sql("insert into vehicle_connector_types(vehicle_id,connector_type_id) values(?,?)").params(model,dc).update();
        jdbc.sql("""
                insert into connectors(station_id,connector_type_id,power_kw,status,code)
                values(?,?,120,'occupied','DC-A'),(?,?,7,'available','AC-A')
                """).params(station,dc,station,ac).update();

        doAnswer(call -> {
            AiProvider.Context context=call.getArgument(0);
            var execute=context.execute();
            assertTrue(context.declarations().stream().noneMatch(d->d.name().contains("suggestion")
                    || d.name().contains("schema") || d.effect()==com.smart.evcharging.backend.service.ai.AiTools.Effect.MUTATION));
            if (context.turns().getLast().text().equals("Verify compatibility")) {
                var denied=execute.execute("get_vehicle_model_details","other",json.createObjectNode().put("nickname","Other vehicle"));
                assertEquals("VEHICLE_NOT_FOUND",denied.path("status").asText());
                var energy=execute.execute("estimate_charging_cost","energy",json.createObjectNode()
                        .put("nickname","Commute").put("initial_soc",0.2).put("target_soc",0.8));
                assertEquals(36,energy.path("energy_required_kwh").asInt());
                var result=execute.execute("check_vehicle_station_compatibility","check",
                        json.createObjectNode().put("nickname","Commute").put("station_name","Phase5 station"));
                assertTrue(result.path("brand_access_allowed").asBoolean());
                assertTrue(result.path("technically_compatible").asBoolean());
                assertEquals(1,result.path("compatible_connector_count").asInt());
                assertEquals(0,result.path("recorded_available_connector_count").asInt());
                assertEquals("NO_RECORDED_AVAILABLE_CONNECTOR",result.path("result").asText());
                assertFalse(result.toString().contains(model.toString()));
            } else {
                var cost=execute.execute("estimate_charging_cost","cost",json.createObjectNode()
                        .put("previous_vehicle",true).put("previous_station",true).put("previous_calculation",true));
                assertEquals(144000,cost.path("estimated_cost_vnd").asInt());
                var time=execute.execute("estimate_charging_time","time",json.createObjectNode()
                        .put("previous_vehicle",true).put("previous_station",true).put("previous_calculation",true));
                assertEquals(36,time.path("ideal_minutes").asInt());
            }
            call.<Consumer<String>>getArgument(2).accept("Verified fixture.");
            return null;
        }).when(provider).stream(any(),any(),any());

        UUID conversation=create(driver);
        String first=id(send(driver,conversation,"Verify compatibility","TEXT").path("assistant_message"));
        var answer=waitFor(MESSAGES+"/"+first,driver,m->m.path("status").asText().equals("COMPLETED"));
        assertEquals("OPEN_STATION_DETAIL",answer.path("actions").path(0).path("type").asText());
        String next=id(send(driver,conversation,"Estimate using the previous vehicle and station","TEXT").path("assistant_message"));
        waitFor(MESSAGES+"/"+next,driver,m->m.path("status").asText().equals("COMPLETED"));
    }

    private JsonNode confirmLatest(String driver,UUID conversation,String text,String decision) throws Exception {
        String messageId=id(send(driver,conversation,text,"TEXT").path("assistant_message"));
        var message=waitFor(MESSAGES+"/"+messageId,driver,m->m.path("status").asText().equals("COMPLETED"));
        String action=message.path("actions").path(0).path("payload").path("confirmation_id").asText();
        assertFalse(action.isBlank(),message.toString());
        return data("POST",ROOT+"/actions/"+action+"/"+decision,driver,Map.of("client_request_id",UUID.randomUUID()),200);
    }

    private long messagesCount(UUID conversation) {
        return jdbc.sql("select count(*) from ai_messages where conversation_id = ?").param(conversation).query(Long.class).single();
    }

    private String session(String role) {
        String email = UUID.randomUUID() + "@example.test";
        String password = "fixture-ai-test-password";
        jdbc.sql("insert into users(name,email,password_hash,role,email_verified) values(?,?,?,?,true)")
                .params("AI fixture", email, new BCryptPasswordEncoder().encode(password), role).update();
        return auth.login(new Login(email, password, "driver".equals(role) ? "mobile" : "web")).accessToken();
    }

    private UUID create(String driver) throws Exception {
        return UUID.fromString(id(data("POST", CONVERSATIONS, driver, null, 201)));
    }

    private JsonNode send(String driver, UUID conversation, String text, String type) throws Exception {
        return data("POST", CONVERSATIONS + "/" + conversation + "/messages", driver,
                body(text, type, UUID.randomUUID()), 202);
    }

    private static Map<String, Object> body(String text, String type, UUID requestId) {
        return Map.of("content", text, "input_type", type, "client_request_id", requestId);
    }

    private JsonNode waitFor(String path, String driver, java.util.function.Predicate<JsonNode> condition) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(14);
        do {
            JsonNode value = data("GET", path, driver, null, 200);
            if (condition.test(value)) return value;
            Thread.sleep(50);
        } while (System.nanoTime() < deadline);
        throw new AssertionError("Message did not reach the expected state");
    }

    private HttpRequest.Builder request(String method, String path, String token, Object body) {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(15));
        if (token != null) builder.header("Authorization", "Bearer " + token);
        return builder.header("Content-Type", "application/json").method(method, body == null
                ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
    }

    private HttpResponse<String> call(String method, String path, String token, Object body) throws Exception {
        return http.send(request(method, path, token, body).build(), HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode data(String method, String path, String token, Object body, int status) throws Exception {
        return decode(call(method, path, token, body), status);
    }

    private JsonNode decode(HttpResponse<String> response, int status) {
        assertEquals(status, response.statusCode(), response.body());
        return json.readTree(response.body()).path("data");
    }

    private static String id(JsonNode data) {
        return data.path("id").asText();
    }

    private static String readEvent(BufferedReader reader, String event) throws Exception {
        for (String line; (line = reader.readLine()) != null;) {
            if (line.equals("event:" + event)) {
                for (String data; (data = reader.readLine()) != null && !data.isBlank();) {
                    if (data.startsWith("data:")) return data.substring(5);
                }
            }
        }
        throw new AssertionError("Missing SSE event " + event);
    }
}
