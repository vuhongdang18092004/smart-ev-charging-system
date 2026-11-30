package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.StationSuggestionResponse;
import com.smart.evcharging.backend.service.StationSuggestionService;
import java.security.Principal;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/trips")
public class TripSuggestionController extends BaseController {
    private final StationSuggestionService service;

    @PostMapping("/{tripId}/suggest-stations")
    public ResponseEntity<ApiResponse<StationSuggestionResponse>> suggest(
            @PathVariable UUID tripId, @RequestParam(required = false) Integer topK, Principal user, Locale locale) {
        return ok(service.suggest(tripId, user.getName(), topK, locale));
    }
}
