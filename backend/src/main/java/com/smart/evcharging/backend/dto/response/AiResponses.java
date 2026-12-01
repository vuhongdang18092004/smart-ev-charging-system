package com.smart.evcharging.backend.dto.response;

import com.smart.evcharging.backend.entity.AiMessage.InputType;
import com.smart.evcharging.backend.entity.AiMessage.Role;
import com.smart.evcharging.backend.entity.AiMessage.Status;
import com.smart.evcharging.backend.dto.request.StationFilter;
import tools.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class AiResponses {
    private AiResponses() {}

    public enum ActionType {
        OPEN_STATION_SEARCH, OPEN_STATION_DETAIL, OPEN_MAP, OPEN_NAVIGATION,
        OPEN_FAVORITES, OPEN_MY_VEHICLES, OPEN_SAVED_TRIPS
    }

    public record Action(ActionType type, String label, ActionPayload payload) {
        public Action {
            if (type == null || label == null || label.isBlank() || label.length() > 100) {
                throw new IllegalArgumentException();
            }
            boolean valid = switch (type) {
                case OPEN_STATION_SEARCH -> payload instanceof SearchPayload search && search.filters() != null;
                case OPEN_STATION_DETAIL, OPEN_NAVIGATION -> payload instanceof StationPayload station && station.stationId() != null;
                case OPEN_MAP -> payload instanceof NoPayload || payload instanceof SearchPayload search && search.filters() != null;
                case OPEN_FAVORITES, OPEN_MY_VEHICLES, OPEN_SAVED_TRIPS -> payload instanceof NoPayload;
            };
            if (!valid) throw new IllegalArgumentException();
        }
    }

    public sealed interface ActionPayload permits NoPayload, StationPayload, SearchPayload {}
    public record NoPayload() implements ActionPayload {}
    public record StationPayload(UUID stationId) implements ActionPayload {}
    public record SearchPayload(StationFilter filters, String locationName, boolean currentLocation) implements ActionPayload {
        public SearchPayload {
            if (filters == null || locationName != null && (locationName.isBlank() || locationName.length() > 255)
                    || filters.latitude() != null && !(Math.abs(filters.latitude()) <= 90)
                    || filters.longitude() != null && !(Math.abs(filters.longitude()) <= 180)
                    || filters.radiusKm() != null && !(filters.radiusKm() >= .1 && filters.radiusKm() <= 50)
                    || (filters.latitude() == null) != (filters.longitude() == null)
                    || currentLocation && (filters.latitude() != null || filters.radiusKm() == null)
                    || !currentLocation && (filters.latitude() == null) != (filters.radiusKm() == null)) {
                throw new IllegalArgumentException();
            }
        }
        public SearchPayload(UUID operatorId, String locationName, double latitude, double longitude, double radiusKm) {
            this(new StationFilter(null, operatorId, null, null, null).withLocation(latitude, longitude, radiusKm),
                    locationName, false);
        }
    }

    public record Message(UUID id, UUID conversationId, Role role, Status status, String content,
            InputType inputType, UUID replyToMessageId, String speechText, List<JsonNode> actions,
            String errorCode, Instant createdAt, Instant updatedAt, Instant completedAt) {}

    public record Accepted(Message userMessage, Message assistantMessage) {}

    public record Event(UUID messageId, long sequence, Status status, String content, String errorCode) {}
}
