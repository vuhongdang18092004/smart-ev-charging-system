package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.request.AiRequests.Send;
import com.smart.evcharging.backend.dto.response.AiResponses.Accepted;
import com.smart.evcharging.backend.dto.response.AiResponses.Message;
import com.smart.evcharging.backend.dto.response.PaginatedResponse;
import com.smart.evcharging.backend.entity.AiConversation;
import java.util.Locale;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

public interface AiSupportService {
    AiConversation create(String email, String title, Locale locale);
    PaginatedResponse<AiConversation> conversations(String email, Pageable page);
    AiConversation conversation(String email, UUID id);
    AiConversation rename(String email, UUID id, String title);
    void delete(String email, UUID id);
    PaginatedResponse<Message> messages(String email, UUID id, Pageable page);
    Accepted send(String email, UUID id, Send request);
    Message message(String email, UUID id);
    SseEmitter stream(String email, UUID id);
    Message cancel(String email, UUID id);
    Message regenerate(String email, UUID id);
}
