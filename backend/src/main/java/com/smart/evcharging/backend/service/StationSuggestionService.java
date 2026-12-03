package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.response.StationSuggestionResponse;
import com.smart.evcharging.backend.service.suggestion.SuggestionData.Trip;
import java.util.Locale;
import java.util.UUID;

public interface StationSuggestionService {
    StationSuggestionResponse suggest(UUID tripId, String email, Integer topK, Locale locale);
    StationSuggestionResponse computeForDriver(String email, Trip trip, Integer requested, Locale locale);

    StationSuggestionResponse compute(Trip input, Integer topK, Locale locale);
}
