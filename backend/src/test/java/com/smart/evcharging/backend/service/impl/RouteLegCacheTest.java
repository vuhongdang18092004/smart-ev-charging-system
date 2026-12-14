package com.smart.evcharging.backend.service.impl;

import static org.junit.jupiter.api.Assertions.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Route;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

@Timeout(10)
class RouteLegCacheTest {
    final AtomicLong now = new AtomicLong();
    final RouteLegCache cache = new RouteLegCache(now::get, 2, 3, 2000, 2);
    final Duration timeout = Duration.ofSeconds(3);
    final UUID session = UUID.randomUUID();
    final Point a = new Point(10, 105), b = new Point(11, 106);
    final Route route = new Route(120, 80, List.of(a, b));
    final RouteLegCache.Key key = new RouteLegCache.Key(session, a, b, "car");
    final AtomicInteger calls = new AtomicInteger();

    Route read(RouteLegCache.Key k) {
        return cache.get(k, timeout, () -> { calls.incrementAndGet(); return route; });
    }

    @Test void exactDirectedKeysAndIsolation() {
        assertEquals(read(key), read(key));
        read(new RouteLegCache.Key(session, b, a, "car"));
        read(new RouteLegCache.Key(session, a, b, "other"));
        read(new RouteLegCache.Key(session, a, new Point(11,106.00000001), "car"));
        read(new RouteLegCache.Key(UUID.randomUUID(), a, b, "car"));
        assertEquals(5, calls.get());
        assertEquals(1, cache.stats().hits());
        assertEquals(2, cache.stats().evictions());
        assertFalse(key.toString().contains("105"));
    }

    @Test void seededRouteHasFixedDeadlineAndImmutablePoints() {
        var list = new ArrayList<>(route.points());
        cache.seed(key, new Route(120, 80, list));
        list.clear();
        now.set(Duration.ofSeconds(299).toNanos());
        assertEquals(route, read(key));
        assertThrows(UnsupportedOperationException.class, () -> read(key).points().clear());
        now.set(Duration.ofMinutes(5).toNanos());
        read(key);
        assertEquals(1, calls.get());
        assertEquals(1, cache.stats().expired());
    }

    @Test void globalLruAndWeightBound() {
        read(key);
        for (int i = 0; i < 100; i++) {
            read(new RouteLegCache.Key(UUID.randomUUID(), a, b, "car"));
            read(key);
        }
        assertEquals(3, cache.stats().entries());
        assertEquals(98, cache.stats().evictions());
        assertEquals(101, calls.get());
        var limited = new RouteLegCache(now::get, 64, 512, 1000, 2);
        limited.seed(key, route);
        limited.seed(new RouteLegCache.Key(session, b, a, "car"), route);
        assertEquals(1, limited.stats().entries());
        var large = new ArrayList<>(Collections.nCopies(100, a));
        large.add(b);
        limited.seed(key, new Route(10, 10, large));
        assertEquals(1, limited.stats().entries());
        assertTrue(limited.stats().bytes() <= 1000);
    }

    @Test void failuresAndMalformedGeometryCanRetry() {
        for (var bad : List.of(new Route(1, 1, List.of(a)), new Route(1, 1, List.of(a,a)),
                new Route(Double.NaN, 1, List.of(a,b)), new Route(1, -1, List.of(a,b)))) {
            assertThrows(CustomBusinessException.class, () -> cache.get(key, timeout, () -> bad));
        }
        assertThrows(IllegalStateException.class, () -> cache.get(key, timeout, () -> { throw new IllegalStateException(); }));
        assertEquals(0, cache.stats().running());
        assertEquals(0, cache.stats().entries());
        assertEquals(route, read(key));
    }

    @Test void timedOutWaiterDoesNotDiscardSharedRoute() {
        var gate = new CompletableFuture<Route>();
        try {
            var failure = assertThrows(CustomBusinessException.class,
                    () -> cache.get(key, Duration.ofMillis(1), gate::join));
            assertEquals(504, failure.getStatus().value());
        } finally {
            gate.complete(route);
        }
        assertEquals(route, read(key));
        assertEquals(route, read(key));
        assertEquals(0, calls.get());
        assertEquals(1, cache.stats().misses());
        assertTrue(cache.stats().hits() >= 1);
    }

    @Test void waiterCancellationDoesNotCancelIndependentOrSharedWork() throws Exception {
        var gate = new CompletableFuture<Route>();
        var started = new CountDownLatch(1);
        try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = workers.submit(() -> cache.get(key, timeout, () -> { started.countDown(); return gate.join(); }));
            assertTrue(started.await(2, TimeUnit.SECONDS));
            var second = workers.submit(() -> read(key));
            while (cache.stats().joined() == 0) Thread.sleep(1);
            first.cancel(true);
            assertEquals(route, read(new RouteLegCache.Key(session, b, a, "car")));
            gate.complete(route);
            assertEquals(route, second.get());
            assertEquals(1, calls.get());
            assertEquals(2, cache.stats().misses());
        } finally { gate.complete(route); }
    }

    @Test void failedFlightReleasedAndOverloadBounded() throws Exception {
        var limited = new RouteLegCache(now::get, 2, 2, 2000, 1);
        var gate = new CompletableFuture<Route>();
        try (var workers = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = workers.submit(() -> limited.get(key, timeout, gate::join));
            while (limited.stats().running() == 0) Thread.sleep(1);
            var second = workers.submit(() -> limited.get(key, timeout, () -> route));
            while (limited.stats().joined() == 0) Thread.sleep(1);
            assertEquals(429, assertThrows(CustomBusinessException.class, () ->
                    limited.get(new RouteLegCache.Key(session,b,a,"car"), timeout, () -> route)).getStatus().value());
            gate.completeExceptionally(new IllegalStateException());
            assertThrows(ExecutionException.class, first::get);
            assertThrows(ExecutionException.class, second::get);
            assertEquals(route, limited.get(key, timeout, () -> route));
        } finally { gate.complete(route); }
    }
}
