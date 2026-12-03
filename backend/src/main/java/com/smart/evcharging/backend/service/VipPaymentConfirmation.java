package com.smart.evcharging.backend.service;

import static com.smart.evcharging.backend.dto.response.PaymentResponse.ConfirmationEmailStatus.*;

import com.smart.evcharging.backend.dto.response.PaymentResponse.ConfirmationEmailStatus;
import com.smart.evcharging.backend.repository.PaymentOrderRepository;
import com.smart.evcharging.backend.repository.PaymentOrderRepository.Confirmation;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.context.MessageSource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.StringUtils;
import org.springframework.web.util.HtmlUtils;

@Slf4j
@Component
public class VipPaymentConfirmation {
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{\\{(\\w+)}}");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")
            .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final PaymentOrderRepository orders;
    private final JavaMailSender mail;
    private final Executor executor;
    private final String from;
    private final MessageSource messages;
    private final String template;

    public VipPaymentConfirmation(PaymentOrderRepository orders, JavaMailSender mail,
            @Qualifier("applicationTaskExecutor") Executor executor, MessageSource messages,
            @Value("${spring.mail.username:}") String from) throws IOException {
        this.orders = orders;
        this.mail = mail;
        this.executor = executor;
        this.from = from;
        this.messages = messages;
        this.template = new ClassPathResource("text/vip-payment-confirmation.html")
                .getContentAsString(StandardCharsets.UTF_8);
    }

    public record PaymentFulfilled(UUID paymentId) {}

    @TransactionalEventListener
    public void afterCommit(PaymentFulfilled event) {
        try {
            executor.execute(() -> persistResult(event.paymentId(), send(event.paymentId())));
        } catch (RuntimeException ex) {
            log.warn("VIP confirmation scheduling failed paymentId={} category={}", event.paymentId(),
                    ex.getClass().getSimpleName());
            persistResult(event.paymentId(), FAILED);
        }
    }

    private ConfirmationEmailStatus send(UUID paymentId) {
        try {
            var confirmation = orders.confirmation(paymentId);
            if (confirmation.isEmpty()) {
                log.warn("VIP confirmation skipped paymentId={} reason=no-verified-recipient", paymentId);
                return SKIPPED;
            }
            var details = confirmation.get();
            var message = mail.createMimeMessage();
            var helper = new MimeMessageHelper(message, StandardCharsets.UTF_8.name());
            if (StringUtils.hasText(from)) helper.setFrom(from);
            helper.setTo(details.email());
            helper.setSubject(messages.getMessage("payment.vip-confirmation.subject", null, Locale.forLanguageTag("vi-VN")));
            helper.setText(render(details), true);
            mail.send(message);
            log.info("VIP confirmation sent paymentId={}", paymentId);
            return SENT;
        } catch (Exception ex) {
            log.warn("VIP confirmation delivery failed paymentId={} category={}", paymentId,
                    ex.getClass().getSimpleName());
            return FAILED;
        }
    }

    private void persistResult(UUID paymentId, ConfirmationEmailStatus status) {
        try {
            orders.finishConfirmation(paymentId, status);
        } catch (RuntimeException ex) {
            log.warn("VIP confirmation status update failed paymentId={} status={} category={}", paymentId,
                    status, ex.getClass().getSimpleName());
        }
    }

    private String render(Confirmation details) {
        var currency = NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN"));
        var values = Map.of(
                "driver", details.driverName(),
                "quota", Integer.toString(MembershipService.QUOTA),
                "days", Integer.toString(MembershipService.DAYS),
                "order", Long.toString(details.orderCode()),
                "amount", currency.format(details.amountVnd()),
                "paid", TIME.format(details.paidAt()),
                "activated", TIME.format(details.fulfilledAt()),
                "expires", TIME.format(details.fulfilledAt().plus(MembershipService.DAYS, ChronoUnit.DAYS)));
        return PLACEHOLDER.matcher(template).replaceAll(match ->
                Matcher.quoteReplacement(HtmlUtils.htmlEscape(values.get(match.group(1)))));
    }
}
