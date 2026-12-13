package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.request.StationSuggestionRequest;
import com.smart.evcharging.backend.dto.request.TripPlanRequest;
import com.smart.evcharging.backend.dto.response.TripWorkflowResponse.*;
import java.util.Locale;
import java.util.UUID;

public interface TripWorkflowService {
    Suggestion suggest(String email, StationSuggestionRequest request, Locale locale);
    StationRoutePreview stationRoute(String email, TripPlanRequest.StationRoute request);
    Preview preview(String email, TripPlanRequest request);
    Progress progress(String email, TripPlanRequest.Progress request);
    Saved save(String email, UUID planId);
}
