package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.request.StationSuggestionRequest;
import com.smart.evcharging.backend.dto.request.TripPlanRequest;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.TripWorkflowResponse.*;
import com.smart.evcharging.backend.service.TripWorkflowService;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1")
public class TripWorkflowController extends BaseController {
    private final TripWorkflowService trips;

    @PostMapping("/suggestions/stations")
    public ResponseEntity<ApiResponse<Suggestion>> suggest(Principal driver, Locale locale,
            @Valid @RequestBody StationSuggestionRequest request) {
        return ok(trips.suggest(driver.getName(), request, locale));
    }

    @PostMapping("/suggestions/stations/route")
    public ResponseEntity<ApiResponse<StationRoutePreview>> stationRoute(Principal driver,
            @Valid @RequestBody TripPlanRequest.StationRoute request) {
        return ok(trips.stationRoute(driver.getName(), request));
    }

    @PostMapping("/trips/preview")
    public ResponseEntity<ApiResponse<Preview>> preview(Principal driver, @Valid @RequestBody TripPlanRequest request) {
        return ok(trips.preview(driver.getName(), request));
    }

    @PostMapping("/trips")
    public ResponseEntity<ApiResponse<Saved>> save(Principal driver, @Valid @RequestBody TripPlanRequest.Save request) {
        return ResponseEntity.status(201).body(ApiResponse.success(trips.save(driver.getName(), request.planId())));
    }

    @PostMapping("/trips/progress")
    public ResponseEntity<ApiResponse<Progress>> progress(Principal driver, @Valid @RequestBody TripPlanRequest.Progress request) {
        return ok(trips.progress(driver.getName(), request));
    }
}
