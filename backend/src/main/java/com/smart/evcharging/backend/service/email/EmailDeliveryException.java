package com.smart.evcharging.backend.service.email;

import lombok.extern.slf4j.Slf4j;

@Slf4j
public final class EmailDeliveryException extends RuntimeException {
    enum Category {
        INVALID_REQUEST, INVALID_RESPONSE, INVALID_CLIENT, INVALID_GRANT, OAUTH_AUTH,
        AUTHENTICATION, PERMISSION_DENIED, QUOTA, UNAVAILABLE, NETWORK,
        CONNECT_TIMEOUT, READ_TIMEOUT, DELIVERY_UNKNOWN
    }

    final Category category;
    final int status;

    EmailDeliveryException(Category category, int status) {
        super(category.name());
        this.category = category;
        this.status = status;
    }

    // Never attach transport exceptions: messages and bodies may include credentials or OTPs.
    static EmailDeliveryService logged(String provider, EmailDeliveryService delivery) {
        return message -> {
            long start = System.nanoTime();
            try {
                EmailMessage.checkAddress(message.recipient());
                EmailMessage.checkHeader(message.subject());
                delivery.send(message);
            } catch (RuntimeException ex) {
                var failure = ex instanceof EmailDeliveryException known ? known :
                        new EmailDeliveryException(ex instanceof IllegalArgumentException
                                ? Category.INVALID_REQUEST : Category.UNAVAILABLE, 0);
                log.warn("Email failure provider={} category={} status={} durationMs={}",
                        provider, failure.category, failure.status, (System.nanoTime() - start) / 1_000_000);
                throw failure;
            }
        };
    }
}
