package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.service.ai.AiConfirmationService;
import com.smart.evcharging.backend.service.ai.AiConfirmationService.Decision;
import com.fasterxml.jackson.annotation.JsonAnySetter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.security.Principal;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/ai/actions")
public class AiConfirmationController extends BaseController {
    private final AiConfirmationService actions;

    public record Request(@NotNull UUID clientRequestId) {
        @JsonAnySetter public void rejectUnexpectedField(String name,Object value) {
            throw new IllegalArgumentException();
        }
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> get(Principal principal,@PathVariable UUID id) {
        return ok(actions.get(principal.getName(),id));
    }
    @PostMapping("/{id}/confirm")
    public ResponseEntity<?> confirm(Principal principal,@PathVariable UUID id,@Valid @RequestBody Request request) {
        return ok(actions.decide(principal.getName(),id,Decision.CONFIRM));
    }
    @PostMapping("/{id}/reject")
    public ResponseEntity<?> reject(Principal principal,@PathVariable UUID id,@Valid @RequestBody Request request) {
        return ok(actions.decide(principal.getName(),id,Decision.REJECT));
    }
    @PostMapping("/{id}/cancel")
    public ResponseEntity<?> cancel(Principal principal,@PathVariable UUID id,@Valid @RequestBody Request request) {
        return ok(actions.decide(principal.getName(),id,Decision.CANCEL));
    }
}
