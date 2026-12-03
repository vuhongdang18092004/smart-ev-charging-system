package com.smart.evcharging.backend.service;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.PayOSProperties;
import com.smart.evcharging.backend.dto.response.PaymentResponse;
import jakarta.annotation.PreDestroy;
import java.util.Optional;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import vn.payos.PayOS;
import vn.payos.core.ClientOptions;
import vn.payos.exception.NotFoundException;
import vn.payos.exception.PayOSException;
import vn.payos.model.v2.paymentRequests.*;
import vn.payos.model.webhooks.WebhookData;

@Slf4j
@Component
public class PayOSClient {
    private final PayOSProperties properties;
    private final PayOS sdk;

    public PayOSClient(PayOSProperties properties) {
        this.properties = properties;
        sdk = properties.configured() ? new PayOS(ClientOptions.builder()
                .clientId(properties.value("CLIENT_ID")).apiKey(properties.value("API_KEY"))
                .checksumKey(properties.value("CHECKSUM_KEY")).maxRetries(0).timeoutMs(10_000)
                .logLevel(ClientOptions.LogLevel.NONE).build()) : null;
    }

    public void requireCheckoutConfiguration() {
        requireSdk();
        if (!properties.canCreate()) throw unavailable(PAYMENT_NOT_CONFIGURED);
    }

    public CreatePaymentLinkResponse create(PaymentResponse order) {
        requireCheckoutConfiguration();
        return call(() -> sdk.paymentRequests().create(CreatePaymentLinkRequest.builder()
                .orderCode(order.orderCode()).amount(order.amountVnd()).description(order.description())
                .returnUrl(properties.value("RETURN_URL")).cancelUrl(properties.value("CANCEL_URL"))
                .expiredAt(order.expiresAt().getEpochSecond()).build()));
    }

    public Optional<PaymentLink> lookup(long orderCode) {
        return call(() -> {
            try {
                return Optional.of(sdk.paymentRequests().get(orderCode));
            } catch (NotFoundException ex) {
                return Optional.empty();
            }
        });
    }

    public PaymentLink cancel(long orderCode) {
        return call(() -> sdk.paymentRequests().cancel(orderCode));
    }

    public WebhookData verify(String payload) {
        requireSdk();
        try {
            return sdk.webhooks().verify(payload);
        } catch (RuntimeException ex) {
            log.warn("PayOS webhook rejected");
            throw new CustomBusinessException(PAYMENT_WEBHOOK_INVALID, HttpStatus.BAD_REQUEST);
        }
    }

    private <T> T call(Supplier<T> action) {
        requireSdk();
        try {
            return action.get();
        } catch (PayOSException ex) {
            log.warn("PayOS request failed category={}", ex.getClass().getSimpleName());
            throw unavailable(PAYMENT_UNAVAILABLE);
        }
    }

    private void requireSdk() {
        if (sdk == null) throw unavailable(PAYMENT_NOT_CONFIGURED);
    }

    private static CustomBusinessException unavailable(String code) {
        return new CustomBusinessException(code, HttpStatus.SERVICE_UNAVAILABLE);
    }

    @PreDestroy
    void close() {
        if (sdk != null) sdk.close();
    }
}
