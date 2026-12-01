package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.dto.request.UserVehicleRequest;
import com.smart.evcharging.backend.repository.AiRepository;
import com.smart.evcharging.backend.service.DriverLibraryService;
import com.smart.evcharging.backend.service.UserVehicleService;
import java.time.OffsetDateTime;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
public class AiConfirmationService {
    public enum Operation { ADD_FAVORITE, REMOVE_FAVORITE, ADD_VEHICLE, UPDATE_VEHICLE, DELETE_VEHICLE, DELETE_TRIP }
    public enum Decision { CONFIRM, REJECT, CANCEL }
    public record Payload(UUID target, UUID model, String name, String expectedName, UUID expectedModel) {}
    public record Proposal(Operation operation, Payload payload, String summary) {}
    public record Snapshot(UUID id, UUID conversationId, Operation operation, String summary, String status,
            OffsetDateTime expiresAt, String failureCode, JsonNode result) {}
    record Stored(Snapshot view, String payload) {}
    private final JdbcClient jdbc;
    private final AiRepository ai;
    private final DriverLibraryService library;
    private final UserVehicleService vehicles;
    private final TransactionTemplate tx;
    private final ObjectMapper json;
    @Value("${app.ai.confirmation-ttl-seconds:300}") private int ttlSeconds;

    UUID stage(UUID owner, UUID conversation, UUID assistant, Proposal proposal) {
        ai.conversation(owner, conversation, true).orElseThrow(DriverLibraryService::missing);
        expire(conversation);
        return jdbc.sql("""
            insert into ai_pending_actions(user_id,conversation_id,assistant_message_id,action_type,action_payload,
                action_summary,status,expires_at) values(?,?,?,?,cast(? as jsonb),?,'PENDING_CONFIRMATION',
                clock_timestamp() + make_interval(secs=>?))
            on conflict (conversation_id) where status='PENDING_CONFIRMATION' do nothing returning id
            """).params(owner,conversation,assistant,proposal.operation().name(),json.writeValueAsString(proposal.payload()),
                proposal.summary(),Math.clamp(ttlSeconds,30,1800)).query(UUID.class).optional().orElse(null);
    }

    private void expire(UUID conversation) {
        jdbc.sql("""
            update ai_pending_actions set status='EXPIRED',updated_at=clock_timestamp()
            where conversation_id=? and status='PENDING_CONFIRMATION' and expires_at<=clock_timestamp()
            """).param(conversation).update();
    }

    public Optional<UUID> pending(UUID owner, UUID conversation) {
        return jdbc.sql("""
            select id from ai_pending_actions where user_id=? and conversation_id=?
              and status='PENDING_CONFIRMATION' and expires_at>clock_timestamp()
            """).params(owner,conversation).query(UUID.class).optional();
    }

    public Optional<UUID> pendingForText(UUID owner, UUID conversation) {
        return jdbc.sql("""
            select a.id from ai_pending_actions a where a.user_id=:driver and a.conversation_id=:conversation
              and a.status='PENDING_CONFIRMATION' and a.expires_at>clock_timestamp()
              and a.assistant_message_id=(select m.id from ai_messages m where m.conversation_id=:conversation
                  order by m.sequence_no desc limit 1)
            """).param("driver",owner).param("conversation",conversation).query(UUID.class).optional();
    }

    public boolean protectedReply(UUID conversation, UUID userMessage) {
        return jdbc.sql("""
            select exists(select 1 from ai_messages m left join ai_pending_actions a on a.assistant_message_id=m.id
              where m.conversation_id=? and m.reply_to_message_id=? and
                (a.id is not null or jsonb_exists(m.metadata,'confirmation_decision')))
            """).params(conversation,userMessage).query(Boolean.class).single();
    }

    public void cancelPending(UUID owner, UUID conversation) {
        jdbc.sql("""
            update ai_pending_actions set status='CANCELLED',updated_at=clock_timestamp()
            where conversation_id=? and user_id=? and status='PENDING_CONFIRMATION'
            """).params(conversation,owner).update();
    }

    public Snapshot get(String email, UUID id) {
        UUID owner=library.driver(email);
        return tx.execute(status -> {
            var stored=owned(owner,id);
            ai.conversation(owner,stored.view().conversationId(),true).orElseThrow(DriverLibraryService::missing);
            expire(stored.view().conversationId());
            return owned(owner,id).view();
        });
    }

    public Snapshot decide(String email, UUID id, Decision decision) {
        UUID owner=library.driver(email);
        try {
            return tx.execute(status -> {
                var current=lock(owner,id);
                if (!current.view().status().equals("PENDING_CONFIRMATION")) return current.view();
                if (decision != Decision.CONFIRM) {
                    transition(id, decision == Decision.REJECT ? "REJECTED" : "CANCELLED", null);
                } else {
                    var payload=json.readValue(current.payload(),Payload.class);
                    UUID target=apply(email,owner,current.view().operation(),payload);
                    jdbc.sql("""
                        update ai_pending_actions set status='COMPLETED',confirmed_at=clock_timestamp(),
                          executed_at=clock_timestamp(),updated_at=clock_timestamp(),execution_result=cast(? as jsonb)
                        where id=?
                        """).params(json.writeValueAsString(java.util.Map.of("operation",current.view().operation().name(),"target_id",target)),id).update();
                }
                return owned(owner,id).view();
            });
        } catch(com.smart.evcharging.backend.common.exception.CustomBusinessException error) {
            return tx.execute(status -> {
                var current=lock(owner,id);
                if (current.view().status().equals("PENDING_CONFIRMATION")) transition(id,"FAILED",error.getCode());
                return owned(owner,id).view();
            });
        }
    }

    private Stored lock(UUID owner, UUID id) {
        var current=owned(owner,id);
        ai.conversation(owner,current.view().conversationId(),true).orElseThrow(DriverLibraryService::missing);
        expire(current.view().conversationId());
        return owned(owner,id);
    }

    private void transition(UUID id,String status,String failure) {
        jdbc.sql("""
            update ai_pending_actions set status=:status,failure_code=:failure,updated_at=clock_timestamp(),
                rejected_at=case when :status='REJECTED' then clock_timestamp() else null end where id=:id
            """).param("status",status).param("failure",failure).param("id",id).update();
    }

    private UUID apply(String email, UUID owner, Operation operation, Payload p) {
        switch(operation) {
            case ADD_FAVORITE -> library.favorite(owner,p.target(),true);
            case REMOVE_FAVORITE -> library.favorite(owner,p.target(),false);
            case ADD_VEHICLE -> { return vehicles.create(email,new UserVehicleRequest(p.model(),p.name())).id(); }
            case UPDATE_VEHICLE, DELETE_VEHICLE -> {
                var unchanged=jdbc.sql("""
                    select id from user_vehicles where id=? and user_id=? and deleted_at is null
                    and name=? and vehicle_info_id=? for update
                    """).params(p.target(),owner,p.expectedName(),p.expectedModel()).query(UUID.class).optional();
                if (unchanged.isEmpty()) throw DriverLibraryService.missing();
                if (operation==Operation.UPDATE_VEHICLE) vehicles.update(email,p.target(),new UserVehicleRequest(p.model(),p.name()));
                else vehicles.delete(email,p.target());
            }
            case DELETE_TRIP -> library.deleteTrip(owner,p.target());
        }
        return p.target();
    }

    private Stored owned(UUID owner,UUID id) {
        return jdbc.sql("""
            select a.* from ai_pending_actions a join ai_conversations c on c.id=a.conversation_id
            where a.id=? and a.user_id=? and c.user_id=? and c.deleted_at is null
            """).params(id,owner,owner).query((row,n)->new Stored(
                new Snapshot(id,row.getObject("conversation_id",UUID.class),Operation.valueOf(row.getString("action_type")),
                    row.getString("action_summary"),row.getString("status"),row.getObject("expires_at",OffsetDateTime.class),
                    row.getString("failure_code"),row.getString("execution_result")==null ? null : json.readTree(row.getString("execution_result"))),
                row.getString("action_payload"))).optional().orElseThrow(DriverLibraryService::missing);
    }

    public static Decision fromUserText(String text) {
        String phrase=Normalizer.normalize(text,Normalizer.Form.NFC).strip().toLowerCase(Locale.ROOT)
                .replaceAll("[.!]+$","").strip().replaceAll("\\s+"," ");
        if (Set.of("đồng ý","xác nhận","có, thực hiện đi","đúng rồi","đồng ý, thực hiện đi").contains(phrase)) return Decision.CONFIRM;
        if (Set.of("không","hủy bỏ","tôi đổi ý rồi","thôi, không xóa nữa").contains(phrase)) return Decision.REJECT;
        return null;
    }
}
