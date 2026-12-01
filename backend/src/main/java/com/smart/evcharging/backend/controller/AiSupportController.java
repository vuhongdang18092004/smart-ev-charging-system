package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.request.AiRequests.Create;
import com.smart.evcharging.backend.dto.request.AiRequests.Rename;
import com.smart.evcharging.backend.dto.request.AiRequests.Send;
import com.smart.evcharging.backend.dto.response.AiResponses.Accepted;
import com.smart.evcharging.backend.dto.response.AiResponses.Message;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.PaginatedResponse;
import com.smart.evcharging.backend.entity.AiConversation;
import com.smart.evcharging.backend.service.AiSupportService;
import jakarta.validation.Valid;
import java.net.URI;
import java.security.Principal;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class AiSupportController extends BaseController {
    private final AiSupportService ai;

    @PostMapping("/conversations")
    public ResponseEntity<ApiResponse<AiConversation>> create(Principal principal, Locale locale,
            @Valid @RequestBody(required = false) Create request) {
        var result = ai.create(principal.getName(), request == null ? null : request.title(), locale);
        return created(URI.create("/api/v1/ai/conversations/" + result.id()), result);
    }

    @GetMapping("/conversations")
    public ResponseEntity<ApiResponse<PaginatedResponse<AiConversation>>> conversations(Principal principal,
            @PageableDefault(size = 20) Pageable page) {
        return ok(ai.conversations(principal.getName(), page));
    }

    @GetMapping("/conversations/{id}")
    public ResponseEntity<ApiResponse<AiConversation>> conversation(Principal principal, @PathVariable UUID id) {
        return ok(ai.conversation(principal.getName(), id));
    }

    @PatchMapping("/conversations/{id}")
    public ResponseEntity<ApiResponse<AiConversation>> rename(Principal principal, @PathVariable UUID id,
            @Valid @RequestBody Rename request) {
        return ok(ai.rename(principal.getName(), id, request.title()));
    }

    @DeleteMapping("/conversations/{id}")
    public ResponseEntity<Void> delete(Principal principal, @PathVariable UUID id) {
        ai.delete(principal.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/conversations/{id}/messages")
    public ResponseEntity<ApiResponse<PaginatedResponse<Message>>> messages(Principal principal, @PathVariable UUID id,
            @PageableDefault(size = 20) Pageable page) {
        return ok(ai.messages(principal.getName(), id, page));
    }

    @PostMapping("/conversations/{id}/messages")
    public ResponseEntity<ApiResponse<Accepted>> send(Principal principal, @PathVariable UUID id,
            @Valid @RequestBody Send request) {
        return ResponseEntity.accepted().body(ApiResponse.success(ai.send(principal.getName(), id, request)));
    }

    @GetMapping("/messages/{id}")
    public ResponseEntity<ApiResponse<Message>> message(Principal principal, @PathVariable UUID id) {
        return ok(ai.message(principal.getName(), id));
    }

    @GetMapping(value = "/messages/{id}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> stream(Principal principal, @PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Accel-Buffering", "no")
                .body(ai.stream(principal.getName(), id));
    }

    @PostMapping("/messages/{id}/cancel")
    public ResponseEntity<ApiResponse<Message>> cancel(Principal principal, @PathVariable UUID id) {
        return ok(ai.cancel(principal.getName(), id));
    }

    @PostMapping("/messages/{id}/regenerate")
    public ResponseEntity<ApiResponse<Message>> regenerate(Principal principal, @PathVariable UUID id) {
        return ResponseEntity.accepted().body(ApiResponse.success(ai.regenerate(principal.getName(), id)));
    }
}
