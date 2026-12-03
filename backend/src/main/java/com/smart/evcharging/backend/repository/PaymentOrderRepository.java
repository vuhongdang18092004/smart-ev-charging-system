package com.smart.evcharging.backend.repository;

import static com.smart.evcharging.backend.repository.DriverMembershipRepository.timestamp;

import com.smart.evcharging.backend.dto.response.PaymentResponse;
import com.smart.evcharging.backend.dto.response.PaymentResponse.ConfirmationEmailStatus;
import com.smart.evcharging.backend.dto.response.PaymentResponse.Status;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@RequiredArgsConstructor
public class PaymentOrderRepository {
    private final JdbcClient jdbc;

    public record Order(UUID userId, String linkId, PaymentResponse view) {}

    public record AdminOrder(Order order, String driverName, String driverEmail,
            ConfirmationEmailStatus confirmationEmailStatus, Instant confirmationEmailSentAt) {}

    public record Confirmation(String email, String driverName, long orderCode, long amountVnd,
            Instant paidAt, Instant fulfilledAt) {}

    public Optional<Confirmation> confirmation(UUID id) {
        return jdbc.sql("""
                SELECT u.email, u.name, p.order_code, p.amount_vnd, p.paid_at, p.fulfilled_at
                FROM payment_orders p JOIN users u ON u.id=p.user_id
                WHERE p.id=:id AND p.status='PAID' AND p.fulfilled_at IS NOT NULL AND p.paid_at IS NOT NULL
                    AND u.email_verified AND u.deleted_at IS NULL AND u.role='driver'
                """).param("id", id).query((rs, row) -> new Confirmation(rs.getString("email"),
                rs.getString("name"), rs.getLong("order_code"), rs.getLong("amount_vnd"),
                instant(rs, "paid_at"), instant(rs, "fulfilled_at"))).optional();
    }

    public long price() {
        return jdbc.sql("SELECT vip_price_vnd FROM membership_config WHERE id=1").query(Long.class).single();
    }

    public void price(long amount) {
        jdbc.sql("UPDATE membership_config SET vip_price_vnd=:amount, updated_at=now() WHERE id=1")
                .param("amount", amount).update();
    }

    public UUID driverId(String email) {
        return jdbc.sql("""
                SELECT id FROM users WHERE lower(email)=lower(:email) AND deleted_at IS NULL
                    AND role='driver' AND status='active'
                """).param("email", email).query(UUID.class).single();
    }

    public boolean activeDriver(UUID id) {
        return jdbc.sql("""
                SELECT EXISTS(SELECT 1 FROM users WHERE id=:id AND deleted_at IS NULL
                    AND role='driver' AND status='active')
                """).param("id", id).query(Boolean.class).single();
    }

    public boolean hasOpenReview(UUID userId) {
        return jdbc.sql("""
                SELECT EXISTS(SELECT 1 FROM payment_orders WHERE user_id=:user
                    AND status='REVIEW_REQUIRED' AND expires_at>now())
                """).param("user", userId).query(Boolean.class).single();
    }

    public Optional<Order> open(UUID userId) {
        return jdbc.sql("""
                SELECT * FROM payment_orders WHERE user_id=:user AND status IN ('CREATING','PENDING')
                """).param("user", userId).query(PaymentOrderRepository::map).optional();
    }

    public Order insert(UUID userId, long amount, Instant expires) {
        long code = jdbc.sql("SELECT nextval('payment_order_code_seq')").query(Long.class).single();
        String description = "VIP" + Long.toString(code, 36).toUpperCase(java.util.Locale.ROOT);
        return jdbc.sql("""
                INSERT INTO payment_orders (user_id, order_code, amount_vnd, description, status, expires_at,
                                            last_checked_at)
                VALUES (:user, :code, :amount, :description, 'CREATING', :expiry, now())
                RETURNING *
                """).param("user", userId).param("amount", amount).param("code", code)
                .param("description", description).param("expiry", timestamp(expires))
                .query(PaymentOrderRepository::map).single();
    }

    public Optional<Order> find(UUID id, boolean lock) {
        return jdbc.sql("SELECT * FROM payment_orders WHERE id=:id" + (lock ? " FOR UPDATE" : ""))
                .param("id", id).query(PaymentOrderRepository::map).optional();
    }

    public Optional<Order> byCode(long code) {
        return jdbc.sql("SELECT * FROM payment_orders WHERE order_code=:code")
                .param("code", code).query(PaymentOrderRepository::map).optional();
    }

    public boolean startCheck(UUID id) {
        return jdbc.sql("""
                UPDATE payment_orders SET last_checked_at=now()
                WHERE id=:id AND fulfilled_at IS NULL
                    AND (last_checked_at IS NULL OR last_checked_at <= now()-interval '30 seconds')
                """).param("id", id).update() == 1;
    }

    public void link(UUID id, String linkId, String qr, String url, String bin, String number, String name) {
        jdbc.sql("""
                UPDATE payment_orders SET payment_link_id=:link, qr_code=:qr, checkout_url=:url,
                    bank_bin=:bin, account_number=:number, account_name=:name, status='PENDING', updated_at=now()
                WHERE id=:id AND status IN ('CREATING','PENDING')
                    AND (payment_link_id IS NULL OR payment_link_id=:link)
                """).param("id", id).param("link", linkId).param("qr", qr).param("url", url)
                .param("bin", bin).param("number", number).param("name", name).update();
    }

    public void result(UUID id, Status status, String linkId, String reference, Instant paid, Instant fulfilled) {
        jdbc.sql("""
                UPDATE payment_orders SET status=:status, payment_link_id=coalesce(payment_link_id,:link),
                    transaction_reference=coalesce(:ref,transaction_reference), paid_at=coalesce(:paid,paid_at),
                    confirmation_email_status=CASE WHEN :requestEmail THEN 'PENDING' ELSE confirmation_email_status END,
                    fulfilled_at=:fulfilled, updated_at=now() WHERE id=:id
                """).param("id", id).param("status", status.name()).param("link", linkId)
                .param("ref", reference).param("paid", timestamp(paid)).param("fulfilled", timestamp(fulfilled))
                .param("requestEmail", fulfilled != null).update();
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void finishConfirmation(UUID id, ConfirmationEmailStatus status) {
        jdbc.sql("""
                UPDATE payment_orders SET confirmation_email_status=:status,
                    confirmation_email_sent_at=CASE WHEN :sent THEN now() END, updated_at=now()
                WHERE id=:id AND confirmation_email_status='PENDING'
                """).param("id", id).param("status", status.name())
                .param("sent", status == ConfirmationEmailStatus.SENT).update();
    }

    public PageImpl<AdminOrder> adminHistory(Status status, Pageable pageable) {
        Pageable bounded = PageRequest.of(pageable.getPageNumber(), Math.min(pageable.getPageSize(), 100));
        String filter = status == null ? "" : " WHERE p.status=:status";
        var rows = bind(jdbc.sql("""
                SELECT p.*, u.name AS driver_name, u.email AS driver_email
                FROM payment_orders p LEFT JOIN users u ON u.id=p.user_id AND u.deleted_at IS NULL
                """ + filter + " ORDER BY p.created_at DESC,p.id LIMIT :limit OFFSET :offset"), null, status)
                .param("limit", bounded.getPageSize()).param("offset", bounded.getOffset())
                .query((rs, row) -> {
                    String emailStatus = rs.getString("confirmation_email_status");
                    return new AdminOrder(map(rs, row), rs.getString("driver_name"), rs.getString("driver_email"),
                            emailStatus == null ? null : ConfirmationEmailStatus.valueOf(emailStatus),
                            instant(rs, "confirmation_email_sent_at"));
                }).list();
        long total = bind(jdbc.sql("SELECT count(*) FROM payment_orders p" + filter), null, status)
                .query(Long.class).single();
        return new PageImpl<>(rows, bounded, total);
    }

    public PageImpl<Order> history(UUID user, Status status, Pageable pageable) {
        Pageable bounded = PageRequest.of(pageable.getPageNumber(), Math.min(pageable.getPageSize(), 100));
        String filter = " FROM payment_orders WHERE true"
                + (user == null ? "" : " AND user_id=:user")
                + (status == null ? "" : " AND status=:status");
        var rows = bind(jdbc.sql("SELECT *" + filter + " ORDER BY created_at DESC,id LIMIT :limit OFFSET :offset"),
                user, status).param("limit", bounded.getPageSize()).param("offset", bounded.getOffset())
                .query(PaymentOrderRepository::map).list();
        long total = bind(jdbc.sql("SELECT count(*)" + filter), user, status).query(Long.class).single();
        return new PageImpl<>(rows, bounded, total);
    }

    private static JdbcClient.StatementSpec bind(JdbcClient.StatementSpec query, UUID user, Status status) {
        if (user != null) query.param("user", user);
        if (status != null) query.param("status", status.name());
        return query;
    }

    private static Order map(ResultSet rs, int row) throws SQLException {
        return new Order(rs.getObject("user_id", UUID.class), rs.getString("payment_link_id"),
                new PaymentResponse(rs.getObject("id", UUID.class), rs.getLong("order_code"), rs.getLong("amount_vnd"),
                        rs.getString("description"), Status.valueOf(rs.getString("status")), rs.getString("qr_code"),
                        rs.getString("checkout_url"), instant(rs, "expires_at"), instant(rs, "paid_at"),
                        instant(rs, "fulfilled_at"), instant(rs, "created_at"), rs.getString("bank_bin"),
                        rs.getString("account_number"), rs.getString("account_name")));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}
