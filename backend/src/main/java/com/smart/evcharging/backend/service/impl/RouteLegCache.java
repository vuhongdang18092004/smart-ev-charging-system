package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Route;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;

/** A key is constructed only after the workflow has checked session ownership. */
@lombok.extern.slf4j.Slf4j
final class RouteLegCache {
    record Key(UUID session, Point from, Point to, String profile) {
        @Override public String toString() { return "RouteKey[redacted]"; }
    }
    private record Entry(Route route, long written, long weight) {}
    record Stats(long hits, long misses, long joined, long evictions, long expired,
                 int entries, long bytes, int running) {}

    private static final long TTL = Duration.ofMinutes(5).toNanos();
    private final LinkedHashMap<Key, Entry> entries = new LinkedHashMap<>(16, .75f, true);
    private final Map<Key, CompletableFuture<Route>> active = new HashMap<>();
    private final LongSupplier ticker;
    private final int perSession, maxEntries, maxFlights;
    private final long budget;
    private long bytes, hits, misses, joined, evictions, expired;

    RouteLegCache() {
        this(System::nanoTime, 64, 512, 16L << 20, 32);
    }

    RouteLegCache(LongSupplier ticker, int perSession, int maxEntries, long budget, int maxFlights) {
        this.ticker = ticker;
        this.perSession = perSession;
        this.maxEntries = maxEntries;
        this.budget = budget;
        this.maxFlights = maxFlights;
    }

    synchronized void purge() {
        long now = ticker.getAsLong();
        entries.values().removeIf(entry -> {
            if (now - entry.written() < TTL) return false;
            bytes -= entry.weight();
            expired++;
            return true;
        });
    }

    private void evict(Key key) {
        bytes -= entries.remove(key).weight();
        evictions++;
    }

    private void store(Key key, Route route) {
        // Conservative estimate for Point + list slot, plus fixed map/key/list overhead.
        long weight = 512L + 48L * route.points().size();
        if (weight > budget) return;
        purge();
        int count = 0;
        Key oldest = null;
        for (Key other : entries.keySet()) {
            if (other.session().equals(key.session())) {
                if (oldest == null) oldest = other;
                count++;
            }
        }
        if (count >= perSession) evict(oldest);
        while (entries.size() >= maxEntries || bytes + weight > budget) evict(entries.firstEntry().getKey());
        entries.put(key, new Entry(route, ticker.getAsLong(), weight));
        bytes += weight;
    }

    private static Route snapshot(Route route) {
        if (route == null || !Double.isFinite(route.distanceKm()) || route.distanceKm() < 0
                || !Double.isFinite(route.minutes()) || route.minutes() < 0 || route.points() == null
                || route.points().size() < 2 || route.points().stream().anyMatch(p -> p == null || !p.valid())
                || route.points().stream().allMatch(route.points().getFirst()::equals)) {
            throw new CustomBusinessException(ErrorCodes.SUGGESTION_MAP_INVALID, HttpStatus.BAD_GATEWAY);
        }
        return new Route(route.distanceKm(), route.minutes(), List.copyOf(route.points()));
    }

    void seed(Key key, Route route) {
        Route copy = snapshot(route);
        synchronized (this) {
            if (!entries.containsKey(key) && !active.containsKey(key)) store(key, copy);
        }
    }

    Route get(Key key, Duration timeout, Supplier<Route> load) {
        CompletableFuture<Route> flight;
        synchronized (this) {
            purge();
            Entry entry = entries.get(key);
            if (entry != null) {
                hits++;
                report();
                return entry.route();
            }
            flight = active.get(key);
            if (flight != null) {
                joined++;
            } else {
                if (active.size() >= maxFlights) {
                    throw new CustomBusinessException("error.too-many-attempts", HttpStatus.TOO_MANY_REQUESTS);
                }
                misses++;
                var created = new CompletableFuture<Route>();
                active.put(key, created);
                // The calling HTTP request can be interrupted without cancelling other waiters.
                try {
                    Thread.startVirtualThread(() -> fetch(key, created, load));
                } catch (RuntimeException | Error failure) {
                    active.remove(key);
                    throw failure;
                }
                flight = created;
            }
        }
        try {
            return flight.get(timeout.toMillis() + 250, TimeUnit.MILLISECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new CustomBusinessException(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        } catch (TimeoutException timeoutFailure) {
            throw new CustomBusinessException(ErrorCodes.SUGGESTION_MAP_TIMEOUT, HttpStatus.GATEWAY_TIMEOUT);
        } catch (ExecutionException failure) {
            if (failure.getCause() instanceof RuntimeException cause) throw cause;
            throw new CustomBusinessException(ErrorCodes.SUGGESTION_MAP_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    private void fetch(Key key, CompletableFuture<Route> flight, Supplier<Route> load) {
        try {
            Route route = snapshot(load.get());
            synchronized (this) {
                store(key, route);
                active.remove(key);
            }
            flight.complete(route);
        } catch (Throwable failure) {
            synchronized (this) { active.remove(key); }
            flight.completeExceptionally(failure);
            if (failure instanceof Error error) throw error;
        } finally {
            report();
        }
    }

    synchronized Stats stats() {
        purge();
        return new Stats(hits, misses, joined, evictions, expired, entries.size(), bytes, active.size());
    }

    private void report() {
        if (log.isDebugEnabled()) {
            Stats s = stats();
            log.debug("Route cache {} avoided={}", s, s.hits() + s.joined());
        }
    }
}
