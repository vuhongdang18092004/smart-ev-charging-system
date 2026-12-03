package com.smart.evcharging.backend.dto.response;

import java.time.Instant;

public record MembershipResponse(String membershipType, int freeQuotaLimit, int freeRemaining,
        int vipQuotaLimit, int vipRemaining, int totalRemaining, Instant nextResetAt,
        Instant vipExpiresAt, boolean canUpgrade) {}
