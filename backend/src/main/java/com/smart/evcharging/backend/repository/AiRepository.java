package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.entity.AiConversation;
import com.smart.evcharging.backend.entity.AiMessage;
import com.smart.evcharging.backend.entity.AiMessage.*;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class AiRepository {
    private final JdbcClient jdbc;

    public Optional<UUID> driverId(String email) {
        return jdbc.sql("""
                select id from users where lower(email) = lower(?) and role = 'driver'
                  and status = 'active' and email_verified and deleted_at is null
                """).param(email).query(UUID.class).optional();
    }

    public AiConversation create(UUID driver, String title, boolean automatic) {
        return jdbc.sql("""
                insert into ai_conversations(user_id, title, auto_title) values (?, ?, ?) returning *
                """).params(driver, title, automatic).query(AiRepository::conversation).single();
    }

    public Page<AiConversation> conversations(UUID driver, Pageable page) {
        var rows = jdbc.sql("""
                select * from ai_conversations where user_id = ? and deleted_at is null
                order by updated_at desc, id desc limit ? offset ?
                """).params(driver, page.getPageSize(), page.getOffset()).query(AiRepository::conversation).list();
        long count = jdbc.sql("select count(*) from ai_conversations where user_id = ? and deleted_at is null")
                .param(driver).query(Long.class).single();
        return new PageImpl<>(rows, page, count);
    }

    public Optional<AiConversation> conversation(UUID driver, UUID id, boolean lock) {
        return jdbc.sql("""
                select * from ai_conversations where id = ? and user_id = ? and deleted_at is null
                """ + (lock ? " for update" : "")).params(id, driver).query(AiRepository::conversation).optional();
    }

    public AiConversation rename(UUID id, String title) {
        return jdbc.sql("""
                update ai_conversations set title = ?, auto_title = false, updated_at = now() where id = ? returning *
                """).params(title, id).query(AiRepository::conversation).single();
    }

    public void touch(UUID id, String title) {
        jdbc.sql("""
                update ai_conversations set title = case when auto_title and cast(:title as text) is not null
                        then :title else title end,
                    auto_title = auto_title and cast(:title as text) is null, updated_at = now() where id = :id
                """).param("title", title).param("id", id).update();
    }

    public void softDelete(UUID id) {
        jdbc.sql("update ai_conversations set deleted_at = now(), updated_at = now() where id = ?").param(id).update();
    }

    public Page<AiMessage> messages(UUID conversationId, Pageable page) {
        var rows = jdbc.sql("""
                select * from ai_messages where conversation_id = ?
                order by sequence_no desc limit ? offset ?
                """).params(conversationId, page.getPageSize(), page.getOffset()).query(AiRepository::message).list();
        long count = jdbc.sql("select count(*) from ai_messages where conversation_id = ?")
                .param(conversationId).query(Long.class).single();
        return new PageImpl<>(rows, page, count);
    }

    public Optional<AiMessage> ownedMessage(UUID driver, UUID id) {
        return jdbc.sql("""
                select m.* from ai_messages m join ai_conversations c on c.id = m.conversation_id
                where m.id = ? and c.user_id = ? and c.deleted_at is null
                """).params(id, driver).query(AiRepository::message).optional();
    }

    public Optional<AiMessage> message(UUID id) {
        return jdbc.sql("select * from ai_messages where id = ?").param(id).query(AiRepository::message).optional();
    }

    public Optional<AiMessage> byRequest(UUID conversationId, UUID requestId) {
        return jdbc.sql("select * from ai_messages where conversation_id = ? and client_request_id = ?")
                .params(conversationId, requestId).query(AiRepository::message).optional();
    }

    public AiMessage firstReply(AiMessage user) {
        return jdbc.sql("""
                select * from ai_messages where conversation_id = ? and reply_to_message_id = ?
                order by sequence_no limit 1
                """).params(user.conversationId(), user.id()).query(AiRepository::message).single();
    }

    public Optional<AiMessage> active(UUID conversationId) {
        return jdbc.sql("select * from ai_messages where conversation_id = ? and status in ('PENDING','PROCESSING')")
                .param(conversationId).query(AiRepository::message).optional();
    }

    public AiMessage insertUser(UUID conversationId, String content, InputType input, UUID requestId) {
        return jdbc.sql("""
                insert into ai_messages(conversation_id, role, content, input_type, status, client_request_id, completed_at)
                values (?, 'USER', ?, ?, 'COMPLETED', ?, now()) returning *
                """).params(conversationId, content, input.name(), requestId).query(AiRepository::message).single();
    }

    public AiMessage insertAssistant(AiMessage user, Instant deadline) {
        return jdbc.sql("""
                insert into ai_messages(conversation_id, role, status, reply_to_message_id, generation_deadline)
                values (?, 'ASSISTANT', 'PENDING', ?, ?) returning *
                """).params(user.conversationId(), user.id(), OffsetDateTime.ofInstant(deadline, ZoneOffset.UTC))
                .query(AiRepository::message).single();
    }

    public boolean start(UUID id) {
        return jdbc.sql("""
                update ai_messages m set status = 'PROCESSING', updated_at = now()
                where m.id = ? and m.status = 'PENDING' and exists (
                    select 1 from ai_conversations c where c.id = m.conversation_id and c.deleted_at is null)
                """).param(id).update() == 1;
    }

    public boolean finish(UUID id, Status status, String content, String metadata) {
        return jdbc.sql("""
                update ai_messages set status = :status, content = :content, metadata = cast(:metadata as jsonb),
                    updated_at = now(), completed_at = now()
                where id = :id and (status = 'PROCESSING' or (status = 'PENDING' and :status <> 'COMPLETED'))
                """).param("status", status.name()).param("content", content).param("metadata", metadata)
                .param("id", id).update() == 1;
    }

    public List<AiMessage> historyBefore(AiMessage user, int limit) {
        return jdbc.sql("""
                select m.* from ai_messages m left join ai_messages parent
                    on parent.conversation_id = m.conversation_id and parent.id = m.reply_to_message_id
                where m.conversation_id = :conversation and m.sequence_no < :before and m.status = 'COMPLETED'
                    and not exists (
                        select 1 from ai_messages newer where newer.conversation_id = m.conversation_id
                            and newer.reply_to_message_id = m.reply_to_message_id and newer.status = 'COMPLETED'
                            and newer.sequence_no > m.sequence_no and newer.sequence_no < :before)
                order by coalesce(parent.sequence_no, m.sequence_no) desc, m.sequence_no desc limit :limit
                """).param("conversation", user.conversationId()).param("before", user.sequenceNo())
                .param("limit", limit).query(AiRepository::message).list();
    }

    public String latestLibraryContext(AiMessage user) {
        return jdbc.sql("""
            select metadata->'library_context' from ai_messages where conversation_id=? and sequence_no<?
            and status='COMPLETED' and jsonb_exists(metadata,'library_context')
            order by sequence_no desc limit 1
            """).params(user.conversationId(),user.sequenceNo()).query(String.class).optional().orElse(null);
    }

    public String latestEvInputs(AiMessage user) {
        return jdbc.sql("""
                select metadata->'ev_inputs' from ai_messages
                where conversation_id=? and sequence_no<? and status='COMPLETED'
                  and jsonb_exists(metadata,'ev_inputs')
                order by sequence_no desc limit 1
                """).params(user.conversationId(),user.sequenceNo()).query(String.class).optional().orElse(null);
    }

    public String latestStationContext(AiMessage user) {
        return jdbc.sql("""
                select m.metadata->'station_context' from ai_messages m
                where m.conversation_id=? and m.sequence_no < ? and m.status='COMPLETED'
                    and jsonb_exists(m.metadata, 'station_context')
                order by m.sequence_no desc limit 1
                """)
                .params(user.conversationId(), user.sequenceNo()).query(String.class).optional().orElse(null);
    }

    public void recoverExpired(String metadata) {
        jdbc.sql("""
                update ai_messages set status = 'FAILED', metadata = cast(? as jsonb), updated_at = now(),
                    completed_at = now()
                where status in ('PENDING','PROCESSING') and generation_deadline < now()
                """).param(metadata).update();
    }

    public boolean schemaAvailable() {
        return jdbc.sql("select to_regclass('ai_messages') is not null").query(Boolean.class).single();
    }

    private static AiConversation conversation(ResultSet row, int index) throws SQLException {
        return new AiConversation(row.getObject("id", UUID.class), row.getString("title"),
                instant(row, "created_at"), instant(row, "updated_at"));
    }

    private static AiMessage message(ResultSet row, int index) throws SQLException {
        String input = row.getString("input_type");
        return new AiMessage(row.getObject("id", UUID.class), row.getObject("conversation_id", UUID.class),
                row.getLong("sequence_no"), Role.valueOf(row.getString("role")), row.getString("content"),
                row.getString("metadata"), input == null ? null : InputType.valueOf(input),
                Status.valueOf(row.getString("status")), row.getObject("reply_to_message_id", UUID.class),
                instant(row, "created_at"), instant(row, "updated_at"), instant(row, "completed_at"),
                instant(row, "generation_deadline"));
    }

    private static Instant instant(ResultSet row, String field) throws SQLException {
        var value = row.getObject(field, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}
