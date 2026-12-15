package com.smart.evcharging.backend;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.common.exception.SuggestionQuotaException;
import com.smart.evcharging.backend.dto.response.PaymentResponse;
import com.smart.evcharging.backend.dto.response.PaymentResponse.Status;
import com.smart.evcharging.backend.service.MembershipService;
import com.smart.evcharging.backend.service.PaymentService;
import com.smart.evcharging.backend.service.PayOSClient;
import java.time.Instant;
import java.util.Properties;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import vn.payos.model.v2.paymentRequests.*;
import vn.payos.model.webhooks.WebhookData;

@org.springframework.test.context.TestPropertySource(properties = {
        "app.mail.provider=smtp", "spring.mail.username=sender@example.test", "spring.mail.password=fixture"
})
@SpringBootTest
@EnabledIfEnvironmentVariable(named = "VIP_INTEGRATION_TEST", matches = "true")
class MembershipPaymentIntegrationTests {
    @Autowired MembershipService memberships;
    @Autowired PaymentService payments;
    @Autowired JdbcClient jdbc;
    @MockitoBean PayOSClient payos;
    @MockitoBean JavaMailSender mail;

    @BeforeEach
    void mockMimeMessage() {
        when(mail.createMimeMessage()).thenAnswer(call -> new MimeMessage(Session.getInstance(new Properties())));
    }

    @Test
    void concurrentRequestsReserveOnlyOneAndTechnicalFailureRefunds() throws Exception {
        var driver = driver();
        quota(driver, 1, 0, "now()+interval '1 day'", "NULL");
        try (var pool = Executors.newFixedThreadPool(5)) {
            var tasks = IntStream.range(0, 5).mapToObj(i -> pool.submit(() -> {
                try {
                    return memberships.withSuggestionQuota(driver.email(), () -> true);
                } catch (SuggestionQuotaException ex) {
                    assertEquals(0, ex.membership().totalRemaining());
                    return false;
                }
            })).toList();
            int accepted = 0;
            for (var task : tasks) if (task.get()) accepted++;
            assertEquals(1, accepted);
        }
        quota(driver, 1, 2, "now()+interval '1 day'", "now()+interval '5 days'");
        assertThrows(IllegalStateException.class, () -> memberships.withSuggestionQuota(driver.email(), () -> {
            throw new IllegalStateException();
        }));
        assertEquals(1, memberships.current(driver.email()).freeRemaining());
        memberships.withSuggestionQuota(driver.email(), List::of);
        assertEquals(0, memberships.current(driver.email()).freeRemaining());
        assertEquals(2, memberships.current(driver.email()).vipRemaining());
        memberships.withSuggestionQuota(driver.email(), List::of);
        assertEquals(1, memberships.current(driver.email()).vipRemaining());
    }

    @Test
    void missedCyclesDoNotAccumulateAndOldReservationCannotRefundNewCycle() {
        var driver = driver();
        assertEquals(30, memberships.current(driver.email()).freeRemaining());
        quota(driver, 3, 7, "now()-interval '70 days'", "now()+interval '5 days'");
        var member = memberships.current(driver.email());
        assertEquals(30, member.freeRemaining());
        assertEquals(7, member.vipRemaining());

        assertThrows(IllegalStateException.class, () -> memberships.withSuggestionQuota(driver.email(), () -> {
            quota(driver, 4, 7, "now()-interval '1 second'", "now()+interval '5 days'");
            assertEquals(30, memberships.current(driver.email()).freeRemaining());
            memberships.withSuggestionQuota(driver.email(), () -> true);
            throw new IllegalStateException();
        }));
        assertEquals(29, memberships.current(driver.email()).freeRemaining());
        quota(driver, 12, 7, "now()+interval '1 day'", "now()-interval '1 second'");
        assertEquals(12, memberships.current(driver.email()).totalRemaining());
    }

    @Test
    void concurrentVerifiedWebhooksFulfillOnceAndKeepOriginalPriceAndFreeUses() throws Exception {
        var driver = driver();
        var other = driver();
        quota(driver, 12, 0, "now()+interval '1 day'", "NULL");
        long originalPrice = payments.price();
        var order = create(driver);
        try {
            payments.changePrice(originalPrice + 1);
            assertEquals(originalPrice, payments.create(driver.email()).amountVnd());
        } finally {
            payments.changePrice(originalPrice);
        }
        assertThrows(CustomBusinessException.class, () -> payments.get(other.email(), order.paymentId()));
        mockPaid(order, order.amountVnd());
        try (var pool = Executors.newFixedThreadPool(4)) {
            var tasks = IntStream.range(0, 4).mapToObj(i -> pool.submit(() -> payments.webhook("verified"))).toList();
            for (var task : tasks) task.get();
        }
        var paid = payments.get(driver.email(), order.paymentId());
        assertEquals(Status.PAID, paid.status());
        assertNotNull(paid.fulfilledAt());
        var member = memberships.current(driver.email());
        assertEquals(42, member.totalRemaining());
        memberships.withSuggestionQuota(driver.email(), () -> true);
        payments.webhook("verified");
        assertEquals(member.vipExpiresAt(), memberships.current(driver.email()).vipExpiresAt());
        assertEquals(41, memberships.current(driver.email()).totalRemaining());
        var email = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mail, timeout(3000).times(1)).send(email.capture());
        assertEquals(driver.email(), email.getValue().getAllRecipients()[0].toString());
        assertEquals("[ChargeOps] Thanh toán thành công - Nâng cấp VIP", email.getValue().getSubject());
        String body = email.getValue().getContent().toString();
        assertTrue(body.contains(java.text.NumberFormat.getIntegerInstance(java.util.Locale.forLanguageTag("vi-VN"))
                .format(originalPrice) + " VNĐ"));
        assertTrue(body.contains("&lt;Test&gt;"));
        verify(mail, after(200).times(1)).send(any(MimeMessage.class));
        awaitEmailStatus(order.paymentId(), "SENT");
        assertTrue(jdbc.sql("SELECT confirmation_email_sent_at IS NOT NULL FROM payment_orders WHERE id=:id")
                .param("id", order.paymentId()).query(Boolean.class).single());
        assertThrows(CustomBusinessException.class, () -> payments.create(driver.email()));
    }

    @Test
    void mismatchedOrCancelledPaymentRequiresReview() {
        var driver = driver();
        var order = create(driver);
        mockPaid(order, order.amountVnd() + 1);
        payments.webhook("verified");
        assertEquals(Status.REVIEW_REQUIRED, payments.get(driver.email(), order.paymentId()).status());
        assertEquals(0, memberships.current(driver.email()).vipRemaining());

        var cancelledDriver = driver();
        var cancelled = create(cancelledDriver);
        when(payos.cancel(cancelled.orderCode())).thenReturn(PaymentLink.builder()
                .id(link(cancelled)).orderCode(cancelled.orderCode()).amount(cancelled.amountVnd())
                .amountPaid(0L).status(PaymentLinkStatus.CANCELLED).createdAt(Instant.now().toString()).amountRemaining(cancelled.amountVnd()).transactions(List.of()).build());
        assertEquals(Status.CANCELLED, payments.cancel(cancelledDriver.email(), cancelled.paymentId()).status());
        mockPaid(cancelled, cancelled.amountVnd());
        payments.webhook("verified");
        assertEquals(Status.REVIEW_REQUIRED, payments.get(cancelledDriver.email(), cancelled.paymentId()).status());
        assertEquals(0, memberships.current(driver.email()).vipRemaining());
    }

    @Test
    void simultaneousCreatesReuseOneOrderAndOneProviderLink() throws Exception {
        var driver = driver();
        configureCreation();
        try (var pool = Executors.newFixedThreadPool(5)) {
            var results = IntStream.range(0, 5).mapToObj(i -> pool.submit(() -> payments.create(driver.email()))).toList();
            UUID id = results.getFirst().get().paymentId();
            for (var result : results) assertEquals(id, result.get().paymentId());
        }
        verify(payos, times(1)).create(any());
    }

    @Test
    void failedOrderUpdateRollsBackMembershipActivation() {
        var donor = create(driver());
        var driver = driver();
        doThrow(new CustomBusinessException("test-provider-failure", org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE))
                .when(payos).create(any());
        assertThrows(CustomBusinessException.class, () -> payments.create(driver.email()));
        var order = payments.history(driver.email(), org.springframework.data.domain.PageRequest.of(0, 10))
                .content().getFirst();
        var transfer = Transaction.builder().reference("mock-reference").amount(order.amountVnd())
                .transactionDateTime(order.createdAt().toString()).accountNumber("fixture").description("fixture").build();
        when(payos.lookup(order.orderCode())).thenReturn(Optional.of(PaymentLink.builder()
                .id(link(donor)).orderCode(order.orderCode()).status(PaymentLinkStatus.PAID)
                .amount(order.amountVnd()).amountPaid(order.amountVnd()).amountRemaining(0L)
                .createdAt(order.createdAt().toString()).transactions(List.of(transfer)).build()));
        when(payos.verify("verified")).thenReturn(WebhookData.builder().orderCode(order.orderCode())
                .paymentLinkId(link(donor)).code("00").currency("VND").amount(order.amountVnd())
                .reference("mock-reference").description("fixture").desc("success").accountNumber("fixture")
                .transactionDateTime(order.createdAt().toString()).build());
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () -> payments.webhook("verified"));
        assertEquals(0, memberships.current(driver.email()).vipRemaining());
        assertEquals(Status.CREATING, payments.get(driver.email(), order.paymentId()).status());
        verify(mail, after(200).never()).send(any(MimeMessage.class));
    }

    @Test
    void reconciliationSendsOnceAndSmtpFailureDoesNotUndoVip() throws InterruptedException {
        var driver = driver();
        var order = create(driver);
        mockPaid(order, order.amountVnd());
        jdbc.sql("UPDATE payment_orders SET last_checked_at=NULL WHERE id=:id")
                .param("id", order.paymentId()).update();
        doThrow(new MailSendException("fixture")).when(mail).send(any(MimeMessage.class));

        assertEquals(Status.PAID, payments.reconcile(driver.email(), order.paymentId()).status());
        verify(mail, timeout(3000)).send(any(MimeMessage.class));
        awaitEmailStatus(order.paymentId(), "FAILED");
        assertEquals(30, memberships.current(driver.email()).vipRemaining());
        assertEquals(Status.PAID, payments.get(driver.email(), order.paymentId()).status());
        payments.webhook("verified");
        verify(mail, after(200).times(1)).send(any(MimeMessage.class));
    }

    @Test
    void adminProjectionIncludesDriverAndHistoricalOrdersStayReadable() {
        var driver = driver();
        var order = create(driver);
        assertEquals("fixture", order.bankBin());
        assertEquals("fixture", order.accountNumber());
        assertEquals("fixture", order.accountName());
        var row = payments.list(Status.PENDING, PageRequest.of(0, 100)).content().stream()
                .filter(value -> value.payment().paymentId().equals(order.paymentId())).findFirst().orElseThrow();
        assertEquals(driver.id(), row.userId());
        assertEquals(driver.email(), row.driverEmail());
        assertEquals("<Test>", row.driverName());
        assertEquals("NOT_REQUESTED", row.confirmationEmailStatus().name());
        jdbc.sql("""
                UPDATE payment_orders SET bank_bin=NULL, account_number=NULL, account_name=NULL,
                    confirmation_email_status=NULL WHERE id=:id
                """).param("id", order.paymentId()).update();
        var legacy = payments.get(driver.email(), order.paymentId());
        assertNull(legacy.accountNumber());
        assertEquals(order.qrCode(), legacy.qrCode());
        assertEquals(order.checkoutUrl(), legacy.checkoutUrl());
        jdbc.sql("UPDATE users SET deleted_at=now() WHERE id=:id").param("id", driver.id()).update();
        var deleted = payments.list(Status.PENDING, PageRequest.of(0, 100)).content().stream()
                .filter(value -> value.payment().paymentId().equals(order.paymentId())).findFirst().orElseThrow();
        assertEquals(driver.id(), deleted.userId());
        assertNull(deleted.driverName());
        assertNull(deleted.driverEmail());
        assertNull(deleted.confirmationEmailStatus());
    }

    private void awaitEmailStatus(UUID id, String expected) throws InterruptedException {
        String last = null;
        long until = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < until) {
            last = jdbc.sql("SELECT confirmation_email_status FROM payment_orders WHERE id=:id")
                    .param("id", id).query(String.class).single();
            if (expected.equals(last)) return;
            Thread.sleep(30);
        }
        assertEquals(expected, last);
    }

    @Test
    void pendingOrdersAndRejectedWebhooksNeverSendEmail() {
        var driver = driver();
        var order = create(driver);
        when(payos.verify("invalid")).thenThrow(new CustomBusinessException("error.payment-webhook-invalid",
                org.springframework.http.HttpStatus.BAD_REQUEST));
        assertThrows(CustomBusinessException.class, () -> payments.webhook("invalid"));
        assertEquals(Status.PENDING, payments.get(driver.email(), order.paymentId()).status());
        verifyNoInteractionsExceptMimeSetup();
    }

    private void verifyNoInteractionsExceptMimeSetup() {
        verify(mail, after(200).never()).send(any(MimeMessage.class));
    }

    @Test
    void vipOrderStoresQrPayloadForCheckout() {
        var driver = driver();
        var order = create(driver);

        assertEquals(Status.PENDING, order.status());
        assertEquals("mock-qr", order.qrCode());
        assertEquals(order.qrCode(), payments.get(driver.email(), order.paymentId()).qrCode());
    }

    @Test
    void reconciliationPersistsExpiredOrderWithoutGrantingVip() {
        var driver = driver();
        var order = create(driver);
        jdbc.sql("update payment_orders set expires_at=now()-interval '1 minute', last_checked_at=null where id=?")
                .param(order.paymentId()).update();
        when(payos.lookup(order.orderCode())).thenReturn(Optional.of(PaymentLink.builder()
                .id(link(order)).orderCode(order.orderCode()).status(PaymentLinkStatus.EXPIRED)
                .amount(order.amountVnd()).amountPaid(0L).amountRemaining(order.amountVnd())
                .createdAt(order.createdAt().toString()).transactions(List.of()).build()));

        assertEquals(Status.EXPIRED, payments.reconcile(driver.email(), order.paymentId()).status());
        assertEquals(Status.EXPIRED, payments.get(driver.email(), order.paymentId()).status());
        assertEquals(0, memberships.current(driver.email()).vipRemaining());
        verify(mail, never()).send(any(MimeMessage.class));
    }

    private PaymentResponse create(Driver driver) {
        configureCreation();
        return payments.create(driver.email());
    }

    private void configureCreation() {
        doAnswer(invocation -> {
            PaymentResponse value = invocation.getArgument(0);
            return CreatePaymentLinkResponse.builder().orderCode(value.orderCode()).amount(value.amountVnd())
                    .paymentLinkId(link(value)).currency("VND").checkoutUrl("https://example.test/checkout")
                    .qrCode("mock-qr").bin("fixture").accountNumber("fixture").accountName("fixture")
                    .description(value.description()).status(PaymentLinkStatus.PENDING).build();
        }).when(payos).create(any());
    }

    private void mockPaid(PaymentResponse order, long amount) {
        var transfer = Transaction.builder().reference("mock-reference").amount(amount)
                .transactionDateTime(order.createdAt().plusSeconds(1).toString()).accountNumber("fixture")
                .description("fixture").build();
        when(payos.lookup(order.orderCode())).thenReturn(Optional.of(PaymentLink.builder()
                .id(link(order)).orderCode(order.orderCode()).status(PaymentLinkStatus.PAID)
                .amount(order.amountVnd()).amountPaid(amount).amountRemaining(0L).createdAt(order.createdAt().toString()).transactions(List.of(transfer)).build()));
        when(payos.verify("verified")).thenReturn(WebhookData.builder().orderCode(order.orderCode())
                .paymentLinkId(link(order)).code("00").currency("VND").amount(amount)
                .reference("mock-reference").description("fixture").desc("success").accountNumber("fixture")
                .transactionDateTime(order.createdAt().toString()).build());
    }

    private static String link(PaymentResponse order) {
        return "mock-" + order.orderCode();
    }

    private Driver driver() {
        String email = UUID.randomUUID() + "@example.test";
        UUID id = jdbc.sql("""
                INSERT INTO users(name,email,password_hash,role,status,email_verified)
                VALUES ('<Test>',:email,'fixture','driver','active',true)
                RETURNING id
                """).param("email", email).query(UUID.class).single();
        memberships.initialize(id, Instant.now().truncatedTo(ChronoUnit.MICROS));
        return new Driver(id, email);
    }

    private void quota(Driver driver, int free, int vip, String reset, String expiry) {
        jdbc.sql(("UPDATE driver_memberships SET free_remaining=:free, vip_remaining=:vip,"
                + " next_reset_at=%s, vip_expires_at=%s WHERE user_id=:id").formatted(reset, expiry))
                .param("free", free).param("vip", vip).param("id", driver.id()).update();
    }

    private record Driver(UUID id, String email) {}
}
