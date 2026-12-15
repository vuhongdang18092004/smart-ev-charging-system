package com.smart.evcharging.backend.service.email;

import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;

public record EmailMessage(String recipient, String subject, String body, Format format) {
    public enum Format { TEXT, HTML }

    static void checkHeader(String value) {
        if (value == null || value.isBlank() || value.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("Invalid email header");
        }
    }

    static void checkAddress(String value) {
        checkHeader(value);
        try {
            var address = new InternetAddress(value, true);
            if (address.isGroup() || !value.equals(address.getAddress())) {
                throw new IllegalArgumentException("Expected a single mailbox");
            }
        } catch (AddressException ignored) {
            throw new IllegalArgumentException("Invalid mailbox");
        }
    }

    @Override public String toString() { return "EmailMessage[redacted]"; }
}
