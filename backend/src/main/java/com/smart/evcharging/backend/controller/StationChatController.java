package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.request.StationChatRequest;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.StationChatResponse;
import com.smart.evcharging.backend.service.StationChatService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/station-chat/messages")
public class StationChatController extends BaseController {
    private final StationChatService chat;

    @PostMapping
    public ResponseEntity<ApiResponse<StationChatResponse>> ask(@Valid @RequestBody StationChatRequest request) {
        return ok(chat.ask(request));
    }
}
