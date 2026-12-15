package com.smart.evcharging.backend.service.email;

@FunctionalInterface
public interface EmailDeliveryService {
    void send(EmailMessage message);
}
