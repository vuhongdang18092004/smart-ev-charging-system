package com.smart.evcharging.backend.service.ai;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.AI_BUSY;
import static com.smart.evcharging.backend.common.constants.ErrorCodes.NOT_FOUND;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.AiProperties;
import com.smart.evcharging.backend.dto.response.AiResponses.Event;
import com.smart.evcharging.backend.dto.response.AiResponses.Message;
import com.smart.evcharging.backend.entity.AiMessage.Status;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Component
public class AiEventStream {
    private static final long HEARTBEAT_NANOS = TimeUnit.SECONDS.toNanos(10);
    private final ScheduledThreadPoolExecutor senders = new ScheduledThreadPoolExecutor(4, Thread.ofPlatform()
            .daemon().name("ai-sse-", 0).factory());
    private final Semaphore subscriptions;
    private final long timeoutMs;

    public AiEventStream(AiProperties properties) {
        senders.setRemoveOnCancelPolicy(true);
        subscriptions = new Semaphore(properties.maxSubscriptions());
        timeoutMs = (properties.generationTimeoutSeconds() + 20L) * 1000;
    }

    public SseEmitter subscribe(UUID id, Supplier<Message> snapshot) {
        if (!subscriptions.tryAcquire()) throw new CustomBusinessException(AI_BUSY, HttpStatus.SERVICE_UNAVAILABLE);
        var stream = new Subscription(id, snapshot);
        try {
            stream.start();
            return stream.emitter;
        } catch (RuntimeException ex) {
            stream.close();
            throw new CustomBusinessException(AI_BUSY, HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    @PreDestroy
    void shutdown() {
        senders.shutdownNow();
    }

    private final class Subscription {
        private final UUID id;
        private final Supplier<Message> snapshot;
        private final SseEmitter emitter = new SseEmitter(timeoutMs);
        private ScheduledFuture<?> poll;
        private boolean closed;
        private long sequence;
        private long lastHeartbeat = System.nanoTime();
        private int sentCharacters;
        private Status status;

        private Subscription(UUID id, Supplier<Message> snapshot) {
            this.id = id;
            this.snapshot = snapshot;
        }

        private synchronized void start() {
            emitter.onCompletion(this::close);
            emitter.onTimeout(this::close);
            emitter.onError(ignored -> close());
            poll = senders.scheduleWithFixedDelay(this::send, 0, 500, TimeUnit.MILLISECONDS);
        }

        private void send() {
            try {
                Message message = snapshot.get();
                String text = message.content();
                if (status == null || text.length() < sentCharacters) {
                    event("started", message.status(), text, null);
                } else {
                    if (status != message.status() && !message.status().terminal()) {
                        event("status", message.status(), null, null);
                    }
                    if (text.length() > sentCharacters && !message.status().terminal()) {
                        event("delta", message.status(), text.substring(sentCharacters), null);
                    }
                }
                sentCharacters = text.length();
                status = message.status();
                if (status.terminal()) {
                    String type = switch (status) {
                        case COMPLETED -> "completed";
                        case CANCELLED -> "cancelled";
                        default -> "error";
                    };
                    event(type, status, text, message.errorCode());
                    close();
                    emitter.complete();
                } else if (System.nanoTime() - lastHeartbeat >= HEARTBEAT_NANOS) {
                    emitter.send(SseEmitter.event().comment("heartbeat"));
                    lastHeartbeat = System.nanoTime();
                }
            } catch (CustomBusinessException ex) {
                try {
                    event("error", Status.FAILED, null, NOT_FOUND);
                } catch (IOException | IllegalStateException ignored) {
                    // The client may have already disconnected.
                }
                close();
                emitter.complete();
            } catch (IOException | RuntimeException ex) {
                close();
                emitter.complete();
            }
        }

        private void event(String type, Status current, String content, String code) throws IOException {
            emitter.send(SseEmitter.event().name(type).id(Long.toString(++sequence))
                    .data(new Event(id, sequence, current, content, code)));
        }

        private synchronized void close() {
            if (closed) return;
            closed = true;
            if (poll != null) poll.cancel(false);
            subscriptions.release();
        }
    }
}
