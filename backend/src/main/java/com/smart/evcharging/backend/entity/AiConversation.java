package com.smart.evcharging.backend.entity;

import java.time.Instant;
import java.util.UUID;

public record AiConversation(UUID id, String title, Instant createdAt, Instant updatedAt) {}
