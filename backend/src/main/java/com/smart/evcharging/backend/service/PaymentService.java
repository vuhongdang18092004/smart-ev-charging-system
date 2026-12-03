package com.smart.evcharging.backend.service;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;
import static com.smart.evcharging.backend.dto.response.PaymentResponse.Status.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.PayOSProperties;
import com.smart.evcharging.backend.dto.response.PaginatedResponse;
import com.smart.evcharging.backend.dto.response.PaymentResponse;
import com.smart.evcharging.backend.dto.response.PaymentResponse.Status;
import com.smart.evcharging.backend.repository.DriverMembershipRepository.Membership;
import com.smart.evcharging.backend.repository.PaymentOrderRepository;
import com.smart.evcharging.backend.repository.PaymentOrderRepository.Order;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import vn.payos.model.v2.paymentRequests.PaymentLink;
import vn.payos.model.v2.paymentRequests.Transaction;
import vn.payos.model.webhooks.WebhookData;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {
    public static final long MAX_PRICE = Integer.MAX_VALUE;
    private static final DateTimeFormatter PAYOS_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final ZoneId PAYOS_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final PaymentOrderRepository orders;
    private final MembershipService memberships;
    private final PayOSClient provider;
    private final PayOSProperties properties;
    private final TransactionTemplate transactions;
    private final ApplicationEventPublisher events;

    public long price() {
        return orders.price();
    }

    public long changePrice(long amount) {
        orders.price(amount);
        return amount;
    }

    public PaymentResponse create(String email) {
        provider.requireCheckoutConfiguration();
        var prepared = transactions.execute(tx -> {
            var member = memberships.refresh(email);
            if (member.vipExpires() != null) throw error(VIP_ACTIVE, HttpStatus.CONFLICT);
            if (orders.hasOpenReview(member.userId())) throw error(PAYMENT_STATE, HttpStatus.CONFLICT);
            return orders.open(member.userId()).map(order -> new Prepared(order, false)).orElseGet(() -> {
                var expiry = Instant.now().plus(properties.expirationMinutes(), ChronoUnit.MINUTES).truncatedTo(ChronoUnit.SECONDS);
                var order = orders.insert(member.userId(), orders.price(), expiry);
                log.info("VIP payment order created paymentId={} orderCode={}", order.view().paymentId(), order.view().orderCode());
                return new Prepared(order, true);
            });
        });
        var order = prepared.order();
        if (prepared.fresh()) return createLink(order);
        if (order.view().status() == CREATING || !Instant.now().isBefore(order.view().expiresAt())) {
            var checked = reconcile(email, order.view().paymentId());
            if (checked.status() == EXPIRED || checked.status() == CANCELLED || checked.status() == FAILED) {
                return create(email);
            }
            return checked;
        }
        return order.view();
    }

    private PaymentResponse createLink(Order order) {
        var view = order.view();
        var link = provider.create(view);
        if (!Objects.equals(link.getOrderCode(), view.orderCode())
                || !Objects.equals(link.getAmount(), view.amountVnd())
                || !"VND".equals(link.getCurrency()) || link.getPaymentLinkId() == null
                || link.getCheckoutUrl() == null || link.getQrCode() == null) {
            throw error(PAYMENT_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        }
        orders.link(view.paymentId(), link.getPaymentLinkId(), link.getQrCode(), link.getCheckoutUrl(),
                link.getBin(), link.getAccountNumber(), link.getAccountName());
        log.info("VIP payment link received paymentId={}", view.paymentId());
        return order(view.paymentId(), false).view();
    }

    public PaymentResponse get(String email, UUID id) {
        return owned(email, id).view();
    }

    public PaginatedResponse<PaymentResponse> history(String email, Pageable page) {
        UUID userId = orders.driverId(email);
        return PaginatedResponse.from(orders.history(userId, null, page).map(Order::view));
    }

    public PaginatedResponse<AdminPayment> list(Status status, Pageable page) {
        return PaginatedResponse.from(orders.adminHistory(status, page)
                .map(row -> new AdminPayment(row.order().userId(), row.order().view(), row.driverName(),
                        row.driverEmail(), row.confirmationEmailStatus(), row.confirmationEmailSentAt())));
    }

    public record AdminPayment(UUID userId, PaymentResponse payment, String driverName, String driverEmail,
            PaymentResponse.ConfirmationEmailStatus confirmationEmailStatus, Instant confirmationEmailSentAt) {}

    public PaymentResponse reconcile(String email, UUID id) {
        var order = owned(email, id);
        if (!orders.startCheck(id)) return order.view();
        var result = provider.lookup(order.view().orderCode());
        if (result.isPresent()) return apply(order, result.get(), null);
        if (order.view().status() != CREATING) throw error(PAYMENT_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        if (Instant.now().isBefore(order.view().expiresAt())) return createLink(order);
        return transactions.execute(tx -> {
            var current = order(id, true);
            if (current.view().status() == CREATING) orders.result(id, EXPIRED, null, null, null, null);
            return order(id, false).view();
        });
    }

    public PaymentResponse cancel(String email, UUID id) {
        var order = owned(email, id);
        if (order.view().status() == CANCELLED) return order.view();
        if (order.view().status() != PENDING) throw error(PAYMENT_STATE, HttpStatus.CONFLICT);
        PaymentLink result;
        try {
            result = provider.cancel(order.view().orderCode());
        } catch (CustomBusinessException ex) {
            var checked = provider.lookup(order.view().orderCode());
            if (checked.isEmpty()) throw ex;
            result = checked.get();
        }
        var view = apply(order, result, null);
        if (view.status() == PENDING) throw error(PAYMENT_STATE, HttpStatus.CONFLICT);
        return view;
    }

    public void webhook(String payload) {
        var data = provider.verify(payload);
        log.debug("PayOS webhook verified orderCode={}", data.getOrderCode());
        if (!"00".equals(data.getCode()) || data.getOrderCode() == null) return;
        var order = orders.byCode(data.getOrderCode()).orElse(null);
        if (order == null) {
            log.warn("PayOS webhook for unknown orderCode={}", data.getOrderCode());
            return;
        }
        if (order.view().fulfilledAt() != null) {
            log.debug("Duplicate PayOS webhook paymentId={}", order.view().paymentId());
            return;
        }
        var confirmation = provider.lookup(data.getOrderCode())
                .orElseThrow(() -> error(PAYMENT_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE));
        apply(order, confirmation, data);
    }

    private PaymentResponse apply(Order original, PaymentLink upstream, WebhookData webhook) {
        return transactions.execute(tx -> {
            var member = memberships.refresh(original.userId());
            UUID id = original.view().paymentId();
            var current = order(id, true);
            var view = current.view();
            if (view.fulfilledAt() != null || view.status() == REVIEW_REQUIRED) return view;

            boolean identity = Objects.equals(upstream.getOrderCode(), view.orderCode())
                    && upstream.getId() != null && (current.linkId() == null || current.linkId().equals(upstream.getId()));
            boolean hasMoney = upstream.getAmountPaid() != null && upstream.getAmountPaid() > 0;
            if (!identity || !Objects.equals(upstream.getAmount(), view.amountVnd()) || upstream.getStatus() == null) {
                if (hasMoney || webhook != null) review(id, null, null, null);
                else throw error(PAYMENT_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
                return order(id, false).view();
            }
            if (upstream.getStatus() == vn.payos.model.v2.paymentRequests.PaymentLinkStatus.PAID) {
                fulfill(current, upstream, webhook, member);
            } else if (hasMoney) {
                review(id, upstream.getId(), null, null);
            } else if (view.status() == CREATING || view.status() == PENDING) {
                Status state = switch (upstream.getStatus()) {
                    case CANCELLED -> CANCELLED;
                    case EXPIRED -> EXPIRED;
                    case FAILED -> FAILED;
                    default -> PENDING;
                };
                if (webhook != null) {
                    if (state == PENDING) throw error(PAYMENT_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
                    review(id, upstream.getId(), webhook.getReference(), paymentTime(webhook.getTransactionDateTime()));
                    return order(id, false).view();
                }
                orders.result(id, state, upstream.getId(), null, null, null);
            }
            return order(id, false).view();
        });
    }

    private void fulfill(Order order, PaymentLink upstream, WebhookData event, Membership member) {
        var view = order.view();
        var received = upstream.getTransactions() == null ? List.<Transaction>of() : upstream.getTransactions();
        var transfer = received.size() == 1 ? received.getFirst() : null;
        var paid = transfer == null ? null : paymentTime(transfer.getTransactionDateTime());
        var reference = transfer == null ? null : transfer.getReference();
        boolean exact = Objects.equals(upstream.getAmountPaid(), view.amountVnd())
                && Long.valueOf(0).equals(upstream.getAmountRemaining())
                && transfer != null && Objects.equals(transfer.getAmount(), view.amountVnd())
                && reference != null && !reference.isBlank();
        boolean eventMatches = event == null || ("VND".equals(event.getCurrency())
                && Objects.equals(event.getPaymentLinkId(), upstream.getId())
                && Objects.equals(event.getAmount(), view.amountVnd()) && Objects.equals(event.getReference(), reference));
        boolean eligible = (view.status() == CREATING || view.status() == PENDING)
                && paid != null && !paid.isAfter(view.expiresAt())
                && !paid.isBefore(view.createdAt().truncatedTo(ChronoUnit.SECONDS));
        if (!exact || !eventMatches || !eligible) {
            review(view.paymentId(), upstream.getId(), reference, paid);
            return;
        }
        if (member.vipExpires() != null || !orders.activeDriver(order.userId())) {
            review(view.paymentId(), upstream.getId(), reference, paid);
            return;
        }
        var activation = Instant.now();
        memberships.activate(member, activation);
        orders.result(view.paymentId(), PAID, upstream.getId(), reference, paid, activation);
        events.publishEvent(new VipPaymentConfirmation.PaymentFulfilled(view.paymentId()));
        log.info("VIP payment fulfilled paymentId={} userId={}", view.paymentId(), order.userId());
    }

    private void review(UUID id, String link, String reference, Instant paid) {
        orders.result(id, REVIEW_REQUIRED, link, reference, paid, null);
        log.warn("VIP payment requires reconciliation paymentId={}", id);
    }

    static Instant paymentTime(String value) {
        if (value == null) return null;
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException ex) {
            try {
                return LocalDateTime.parse(value, PAYOS_TIME).atZone(PAYOS_ZONE).toInstant();
            } catch (DateTimeParseException invalid) {
                return null;
            }
        }
    }

    private Order owned(String email, UUID id) {
        var order = order(id, false);
        UUID user = orders.driverId(email);
        if (!order.userId().equals(user)) throw error(NOT_FOUND, HttpStatus.NOT_FOUND);
        return order;
    }

    private Order order(UUID id, boolean lock) {
        return orders.find(id, lock).orElseThrow(() -> error(NOT_FOUND, HttpStatus.NOT_FOUND));
    }

    private static CustomBusinessException error(String code, HttpStatus status) {
        return new CustomBusinessException(code, status);
    }

    private record Prepared(Order order, boolean fresh) {}
}
