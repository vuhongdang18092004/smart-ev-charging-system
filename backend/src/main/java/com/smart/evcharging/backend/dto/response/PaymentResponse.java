package com.smart.evcharging.backend.dto.response;

import java.time.Instant;
import java.util.UUID;

public record PaymentResponse(UUID paymentId, long orderCode, long amountVnd, String description, Status status,
        String qrCode, String checkoutUrl, Instant expiresAt, Instant paidAt, Instant fulfilledAt, Instant createdAt,
        String bankBin, String accountNumber, String accountName) {
    public enum ConfirmationEmailStatus { NOT_REQUESTED, PENDING, SENT, FAILED, SKIPPED }
    public enum Status { CREATING, PENDING, PAID, CANCELLED, EXPIRED, FAILED, REVIEW_REQUIRED }
}
