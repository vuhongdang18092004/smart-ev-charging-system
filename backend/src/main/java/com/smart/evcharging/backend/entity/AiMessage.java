package com.smart.evcharging.backend.entity;

import java.time.Instant;
import java.util.UUID;

public record AiMessage(UUID id, UUID conversationId, long sequenceNo, Role role, String content,
        String metadata, InputType inputType, Status status, UUID replyToMessageId, Instant createdAt,
        Instant updatedAt, Instant completedAt, Instant generationDeadline) {
    public enum Role { USER, ASSISTANT }
    public enum InputType { TEXT, VOICE }
    public enum Status {
        PENDING, PROCESSING, COMPLETED, CANCELLED, FAILED;

        public boolean terminal() {
            return this == COMPLETED || this == CANCELLED || this == FAILED;
        }
    }
}
