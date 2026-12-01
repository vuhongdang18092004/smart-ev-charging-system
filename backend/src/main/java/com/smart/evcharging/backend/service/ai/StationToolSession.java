package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.dto.response.AiResponses.Action;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import java.util.List;
import java.util.UUID;

public final class StationToolSession {
    public record Previous(StationFilter filters, String locationName, boolean currentLocation,
            List<UUID> stationIds, UUID referencedStation) {}
    final Point currentPosition;
    Previous previous;
    tools.jackson.databind.node.ObjectNode evInputs;
    UUID conversationId;
    AiConfirmationService.Proposal proposal;
    final java.util.Map<String,List<UUID>> references = new java.util.HashMap<>();
    List<Action> actions = List.of();

    StationToolSession(Point currentPosition, Previous previous) {
        this.currentPosition = currentPosition;
        this.previous = previous;
    }
}
