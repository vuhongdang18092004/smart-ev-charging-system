package com.smart.evcharging.backend.repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class DriverMembershipRepository {
    private final JdbcClient jdbc;

    public record Membership(UUID userId, int free, int vip, Instant nextReset, Instant vipExpires) {}

    public void initialize(UUID id, Instant nextReset) {
        jdbc.sql("""
                INSERT INTO driver_memberships (user_id,next_reset_at) VALUES (:id,:reset)
                ON CONFLICT (user_id) DO NOTHING
                """).param("id", id).param("reset", timestamp(nextReset)).update();
    }

    public Membership lock(String email) {
        String condition = "lower(u.email)=lower(:owner) AND u.deleted_at IS NULL AND u.role='driver'";
        var existing = lock(condition, email);
        if (existing.isPresent()) return existing.get();
        jdbc.sql("""
                INSERT INTO driver_memberships (user_id, next_reset_at)
                SELECT id, anchor + (floor(extract(epoch FROM (now() - anchor)) / 2592000) + 1) * interval '720 hours'
                FROM (SELECT id, least(coalesce(created_at, now()), now()) AS anchor FROM users WHERE %s) driver
                ON CONFLICT (user_id) DO NOTHING
                """.formatted(condition.replace("u.", ""))).param("owner", email).update();
        return lock(condition, email).orElseThrow(() -> new com.smart.evcharging.backend.common.exception.CustomBusinessException(
                com.smart.evcharging.backend.common.constants.ErrorCodes.NOT_FOUND, org.springframework.http.HttpStatus.NOT_FOUND));
    }

    public Membership lock(UUID id) {
        return lock("u.id=:owner", id).orElseThrow();
    }

    private Optional<Membership> lock(String ownerCondition, Object owner) {
        return jdbc.sql("""
                SELECT m.* FROM driver_memberships m JOIN users u ON u.id=m.user_id
                WHERE %s
                FOR UPDATE OF m
                """.formatted(ownerCondition)).param("owner", owner).query((rs, row) -> {
            var expiry = rs.getObject("vip_expires_at", OffsetDateTime.class);
            return new Membership(rs.getObject("user_id", UUID.class), rs.getInt("free_remaining"),
                    rs.getInt("vip_remaining"), rs.getObject("next_reset_at", OffsetDateTime.class).toInstant(),
                    expiry == null ? null : expiry.toInstant());
        }).optional();
    }

    public void save(Membership value) {
        jdbc.sql("""
                UPDATE driver_memberships SET free_remaining=:free, vip_remaining=:vip,
                    next_reset_at=:reset, vip_expires_at=:expiry, updated_at=now()
                WHERE user_id=:id
                """).param("free", value.free()).param("vip", value.vip())
                .param("reset", timestamp(value.nextReset()))
                .param("expiry", timestamp(value.vipExpires())).param("id", value.userId()).update();
    }

    public static OffsetDateTime timestamp(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
