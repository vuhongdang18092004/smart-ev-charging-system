package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.AiResponses.Action;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public class AiTools {
    public enum Effect { READ_ONLY, MUTATION_PROPOSAL, MUTATION }
    public record Declaration(String name, String description, JsonNode inputSchema,
            Effect effect, boolean confirmationRequired) {}
    public record Invocation(UUID driverId, UUID assistantMessageId, String providerCallId, StationToolSession session) {
        public Invocation(UUID driverId, UUID assistantMessageId, String providerCallId) {
            this(driverId, assistantMessageId, providerCallId, null);
        }
    }
    public record Result(JsonNode output, List<Action> actions) {}
    public record ExecutionRecord(Invocation invocation, String toolName, String idempotencyKey, Result result) {}

    public interface Tool {
        Declaration declaration();
        void validate(JsonNode arguments);
        void authorize(Invocation invocation);
        Result execute(Invocation invocation, JsonNode arguments, CancellationToken cancellation);
    }

    private final Map<String, Tool> tools;

    public AiTools(List<Tool> registered) {
        tools = registered.stream().filter(tool -> tool.declaration().effect() == Effect.READ_ONLY
                        && !tool.declaration().confirmationRequired()
                        || tool.declaration().effect() == Effect.MUTATION_PROPOSAL && tool.declaration().confirmationRequired())
                .collect(Collectors.toUnmodifiableMap(tool -> tool.declaration().name(), Function.identity()));
    }

    public List<Declaration> declarations() {
        return tools.values().stream().map(Tool::declaration).toList();
    }

    public Result execute(String name, Invocation invocation, JsonNode arguments, CancellationToken cancellation) {
        cancellation.check();
        Tool tool = tools.get(name);
        if (tool == null) throw new CustomBusinessException(ErrorCodes.AI_TOOL_UNAVAILABLE, HttpStatus.UNPROCESSABLE_ENTITY);
        tool.validate(arguments);
        tool.authorize(invocation);
        cancellation.check();
        Result result = tool.execute(invocation, arguments, cancellation);
        cancellation.check();
        return result;
    }
}
