package com.smart.evcharging.backend.service.ai;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.AiProperties;
import com.smart.evcharging.backend.entity.AiMessage;
import com.smart.evcharging.backend.entity.AiMessage.Status;
import com.smart.evcharging.backend.repository.AiRepository;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.FutureTask;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class AiGenerationManager {
    // Recovery allows time for the local worker to persist a timed-out partial response.
    private static final int RECOVERY_GRACE_SECONDS = 15;
    private final AiRepository repository;
    private final AiProvider provider;
    private final AiContextBuilder context;
    private final AiSecrets secrets;
    private final AiMessageMapper mapper;
    private final AiProperties properties;
    private final AiTools tools;
    private final AiConfirmationService confirmations;
    private final org.springframework.transaction.support.TransactionTemplate transaction;
    private final tools.jackson.databind.ObjectMapper json;
    private final ThreadPoolExecutor workers;
    private final ScheduledThreadPoolExecutor watchdog = new ScheduledThreadPoolExecutor(1, Thread.ofPlatform()
            .daemon().name("ai-watchdog-", 0).factory());
    private final Map<UUID, Task> active = new ConcurrentHashMap<>();

    public AiGenerationManager(AiRepository repository, AiProvider provider, AiContextBuilder context,
            AiSecrets secrets, AiMessageMapper mapper, AiProperties properties, AiTools tools, tools.jackson.databind.ObjectMapper json,
            AiConfirmationService confirmations, org.springframework.transaction.support.TransactionTemplate transaction) {
        this.repository = repository;
        this.provider = provider;
        this.context = context;
        this.secrets = secrets;
        this.mapper = mapper;
        this.properties = properties;
        this.tools = tools;
        this.confirmations = confirmations;
        this.transaction = transaction;
        this.json = json;
        workers = new ThreadPoolExecutor(properties.workers(), properties.workers(), 0L, TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(properties.queueCapacity()),
                Thread.ofPlatform().daemon().name("ai-worker-", 0).factory());
        watchdog.scheduleWithFixedDelay(this::expire, 2, 2, TimeUnit.SECONDS);
    }

    public Instant recoveryDeadline() {
        return Instant.now().plusSeconds(properties.generationTimeoutSeconds() + RECOVERY_GRACE_SECONDS);
    }

    public void launch(UUID driver, AiMessage user, AiMessage assistant,
            com.smart.evcharging.backend.service.suggestion.SuggestionData.Point currentPosition) {
        var task = new Task(assistant, new StationToolSession(currentPosition, null));
        task.tools.conversationId = user.conversationId();
        task.owner = driver;
        task.future = new FutureTask<>(() -> run(driver, user, task), null);
        if (active.putIfAbsent(assistant.id(), task) != null) return;
        try {
            workers.execute(task.future);
        } catch (RejectedExecutionException full) {
            stop(task, Status.FAILED, AI_BUSY);
        }
    }

    private void run(UUID driver, AiMessage user, Task task) {
        try {
            task.cancellation.check();
            if (!task.expires.isAfter(Instant.now())) {
                finish(task, Status.FAILED, AI_TIMEOUT);
                return;
            }
            if (!repository.start(task.id)) return;
            var input = context.build(user);
            String references = repository.latestLibraryContext(user);
            if (references != null) {
                for(var entry:json.readTree(references).properties()) {
                    task.tools.references.put(entry.getKey(),entry.getValue().valueStream()
                            .map(item->UUID.fromString(item.asText())).toList());
                }
            }
            String evInputs = repository.latestEvInputs(user);
            if (evInputs != null) task.tools.evInputs = (tools.jackson.databind.node.ObjectNode) json.readTree(evInputs);
            String stored = repository.latestStationContext(user);
            if (stored != null) task.tools.previous = json.readValue(stored, StationToolSession.Previous.class);
            var duplicates = new java.util.HashMap<ToolKey, tools.jackson.databind.JsonNode>();
            String hint = task.tools.previous == null ? "" : " The conversation has a prior station reference or search. "
                    + "Use refine only for edits to the previous search. Previous result numbers refer to the saved order.";
            var withTools = new AiProvider.Context(input.instruction() + hint, input.turns(), tools.declarations(),
                    (name, id, args) -> {
                        task.cancellation.check();
                        var key = new ToolKey(name, args);
                        return duplicates.computeIfAbsent(key, ignored -> executeTool(driver, task, name, id, args));
                    });
            provider.stream(withTools, task.cancellation, task::append);
            boolean inTime = task.expires.isAfter(Instant.now());
            finish(task, inTime ? Status.COMPLETED : Status.FAILED, inTime ? null : AI_TIMEOUT);
        } catch (CustomBusinessException ex) {
            log.debug("AI generation ended with code={}", ex.getCode());
            finish(task, Status.FAILED, ex.getCode());
        } catch (CancellationException ex) {
            // A cancellation normally already owns the terminal transition.
            if (!Thread.currentThread().isInterrupted()) finish(task, Status.CANCELLED, null);
        } catch (RuntimeException ex) {
            log.warn("AI generation failed with type={}", ex.getClass().getSimpleName());
            finish(task, Status.FAILED, AI_UPSTREAM);
        } finally {
            active.remove(task.id, task);
        }
    }

    private record ToolKey(String name, tools.jackson.databind.JsonNode args) {}

    private tools.jackson.databind.JsonNode executeTool(UUID driver, Task task, String name, String id,
            tools.jackson.databind.JsonNode args) {
        task.tools.actions = java.util.List.of();
        long started = System.nanoTime();
        boolean known = tools.declarations().stream().anyMatch(tool -> tool.name().equals(name));
        try {
            return tools.execute(name, new AiTools.Invocation(driver, task.id, id, task.tools), args, task.cancellation).output();
        } catch (StationAiTools.Unresolved ex) {
            return json.createObjectNode().put("status", ex.getMessage());
        } catch (CustomBusinessException ex) {
            return json.createObjectNode().put("status", "UNAVAILABLE").put("code", ex.getCode());
        } finally {
            log.debug("AI tool={} durationMs={}", known ? name : "unknown",
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
        }
    }

    public void cancel(UUID id) {
        Task task = active.get(id);
        if (task == null) repository.finish(id, Status.CANCELLED, "", mapper.metadata(Status.CANCELLED, "", null));
        else stop(task, Status.CANCELLED, null);
    }

    public String partial(UUID id) {
        Task task = active.get(id);
        return task == null ? null : task.partial();
    }

    private void stop(Task task, Status status, String code) {
        try {
            if (!finish(task, status, code)) return;
        } finally {
            // The terminal transition disables append before the upstream is interrupted.
            if (task.terminal()) {
                task.cancellation.cancel();
                task.future.cancel(true);
                workers.remove(task.future);
                active.remove(task.id, task);
            }
        }
    }

    private boolean finish(Task task, Status status, String code) {
        synchronized (task) {
            if (task.finished) return false;
            task.output.flush();
            String text = task.content.toString();
            if (status == Status.COMPLETED && text.isBlank() && task.tools.proposal == null) {
                status = Status.FAILED;
                code = AI_UPSTREAM;
            }
            try {
                if (status == Status.COMPLETED && task.tools.proposal != null) {
                    return Boolean.TRUE.equals(transaction.execute(tx -> {
                        UUID action = confirmations.stage(task.owner,task.tools.conversationId,task.id,task.tools.proposal);
                        var metadata = json.readTree(mapper.metadata(Status.COMPLETED,text,null,task.tools)).deepCopy();
                        var object = (tools.jackson.databind.node.ObjectNode) metadata;
                        if(action != null) object.set("actions",json.valueToTree(java.util.List.of(java.util.Map.of(
                            "type","CONFIRM_MUTATION","label","Xác nhận thao tác","payload",java.util.Map.of("confirmation_id",action)))));
                        String answer = action == null ? "Hãy xử lý yêu cầu xác nhận đang chờ."
                                : "Vui lòng xác nhận thao tác trong thẻ bên dưới.";
                        object.put("speech_text",answer);
                        boolean saved = repository.finish(task.id,Status.COMPLETED,answer,json.writeValueAsString(object));
                        if(!saved) tx.setRollbackOnly();
                        return saved;
                    }));
                }
                return repository.finish(task.id, status, text, mapper.metadata(status, text, code, status == Status.COMPLETED ? task.tools : null));
            } finally {
                task.finished = true;
            }
        }
    }

    private void expire() {
        try {
            Instant now = Instant.now();
            for (Task task : active.values()) {
                if (!task.expires.isAfter(now)) stop(task, Status.FAILED, AI_TIMEOUT);
            }
            if (repository.schemaAvailable()) repository.recoverExpired(mapper.metadata(Status.FAILED, "", AI_INTERRUPTED));
        } catch (RuntimeException ex) {
            log.debug("AI recovery pass failed with type={}", ex.getClass().getSimpleName());
        }
    }

    @PreDestroy
    void shutdown() {
        watchdog.shutdownNow();
        try {
            for (Task task : active.values()) stop(task, Status.FAILED, AI_INTERRUPTED);
        } finally {
            workers.shutdownNow();
        }
    }

    private final class Task {
        private final UUID id;
        private UUID owner;
        private final StationToolSession tools;
        private final Instant expires;
        private final CancellationToken cancellation = new CancellationToken();
        private final StringBuilder content = new StringBuilder();
        private final AiSecrets.Output output = secrets.output(this::appendSafe);
        private final int maxChars = properties.maxOutputTokens() * 16;
        private FutureTask<Void> future;
        private boolean finished;

        private Task(AiMessage message, StationToolSession tools) {
            this.tools = tools;
            id = message.id();
            expires = message.generationDeadline().minusSeconds(RECOVERY_GRACE_SECONDS);
        }

        private synchronized void append(String text) {
            if (!finished && tools.proposal == null) output.append(text);
        }

        private void appendSafe(String text) {
            int remaining = maxChars - content.length();
            if (remaining >= text.length()) content.append(text);
        }

        private synchronized String partial() {
            return finished ? null : content.toString();
        }

        private synchronized boolean terminal() {
            return finished;
        }
    }
}
