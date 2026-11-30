package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.UUID;
import org.springframework.http.HttpStatus;

final class TripPreviewCache<T> {
    private static final int LIMIT = 256;
    private static final Duration TTL = Duration.ofMinutes(10);
    private final LinkedHashMap<UUID, Entry<T>> entries = new LinkedHashMap<>();

    synchronized void put(UUID id, String email, T value) {
        Instant now = Instant.now();
        entries.values().removeIf(entry -> !entry.expires().isAfter(now));
        if (entries.size() >= LIMIT) entries.pollFirstEntry();
        entries.put(id, new Entry<>(email, now.plus(TTL), value));
    }

    synchronized T owned(UUID id, String email) {
        var entry = entries.get(id);
        if (entry == null || !entry.expires().isAfter(Instant.now()) || !entry.email().equalsIgnoreCase(email)) {
            throw new CustomBusinessException(ErrorCodes.TRIP_PREVIEW_NOT_FOUND, HttpStatus.NOT_FOUND);
        }
        return entry.value();
    }

    private record Entry<T>(String email, Instant expires, T value) {}
}
