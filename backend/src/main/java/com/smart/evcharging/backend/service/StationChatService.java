package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.request.StationChatRequest;
import com.smart.evcharging.backend.dto.response.StationChatResponse;

public interface StationChatService {
    StationChatResponse ask(StationChatRequest request);
}
