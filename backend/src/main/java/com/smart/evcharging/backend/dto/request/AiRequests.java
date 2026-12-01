package com.smart.evcharging.backend.dto.request;

import com.smart.evcharging.backend.entity.AiMessage.InputType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.DecimalMax;
import java.time.Instant;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Point;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public final class AiRequests {
    public static final int MAX_CONTENT_LENGTH = 3000;

    private AiRequests() {}

    public record Create(@Size(max = 255) String title) {}
    public record Rename(@NotBlank @Size(max = 255) String title) {}
    public record Send(@NotBlank @Size(max = MAX_CONTENT_LENGTH) String content,
            @NotNull InputType inputType, @NotNull UUID clientRequestId, @Valid CurrentLocation currentLocation) {
        public Send(String content, InputType inputType, UUID clientRequestId) {
            this(content, inputType, clientRequestId, null);
        }
    }

    public record CurrentLocation(@NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
            @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude, @NotNull Instant capturedAt) {
        public Point freshPoint() {
            Instant now = Instant.now();
            var point = new Point(latitude, longitude);
            return point.valid() && !capturedAt.isBefore(now.minusSeconds(90)) && !capturedAt.isAfter(now.plusSeconds(10))
                    ? point : null;
        }
    }
}
