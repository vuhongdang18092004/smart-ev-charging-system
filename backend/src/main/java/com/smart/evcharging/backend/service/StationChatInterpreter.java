package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.request.StationChatRequest;
import com.smart.evcharging.backend.dto.request.StationChatRequest.Interpretation;

public interface StationChatInterpreter {
    Interpretation interpret(StationChatRequest request);
}
