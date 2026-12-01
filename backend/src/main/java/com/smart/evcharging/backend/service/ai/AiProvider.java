package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.entity.AiMessage.Role;
import java.util.List;
import java.util.function.Consumer;

public interface AiProvider {
    record Turn(Role role, String text) {}
    record Context(String instruction, List<Turn> turns, List<AiTools.Declaration> declarations, ToolHandler execute) {
        public Context(String instruction, List<Turn> turns) { this(instruction, turns, List.of(), null); }
    }
    interface ToolHandler {
        tools.jackson.databind.JsonNode execute(String name, String id, tools.jackson.databind.JsonNode args);
    }

    void requireConfigured();

    void stream(Context context, CancellationToken cancellation, Consumer<String> onDelta);
}
