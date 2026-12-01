package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.dto.response.AiResponses.Message;
import com.smart.evcharging.backend.entity.AiMessage;
import com.smart.evcharging.backend.entity.AiMessage.Status;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
@RequiredArgsConstructor
public class AiMessageMapper {
    private final ObjectMapper json;

    public Message view(AiMessage message) {
        var metadata = message.metadata() == null ? null : json.readTree(message.metadata());
        return new Message(message.id(), message.conversationId(), message.role(), message.status(), message.content(),
                message.inputType(), message.replyToMessageId(),
                metadata == null ? null : metadata.path("speech_text").asText(null),
                metadata == null ? List.of() : metadata.path("actions").valueStream().toList(),
                metadata == null ? null : metadata.path("error_code").asText(null),
                message.createdAt(), message.updatedAt(), message.completedAt());
    }

    public String metadata(Status status, String content, String code) {
        return metadata(status, content, code, null);
    }

    public String metadata(Status status, String content, String code, StationToolSession tools) {
        var metadata = json.createObjectNode();
        metadata.put("schema_version", 1);
        if (status == Status.COMPLETED) metadata.put("speech_text", content);
        else metadata.putNull("speech_text");
        metadata.set("actions", json.valueToTree(status == Status.COMPLETED && tools != null ? tools.actions : List.of()));
        if (status == Status.COMPLETED && tools != null && tools.previous != null) {
            metadata.set("station_context", json.valueToTree(tools.previous));
        }
        if (status == Status.COMPLETED && tools != null && !tools.references.isEmpty()) {
            metadata.set("library_context", json.valueToTree(tools.references));
        }
        if (status == Status.COMPLETED && tools != null && tools.evInputs != null) {
            metadata.set("ev_inputs", tools.evInputs);
        }
        if (code != null) metadata.put("error_code", code);
        return json.writeValueAsString(metadata);
    }
}
