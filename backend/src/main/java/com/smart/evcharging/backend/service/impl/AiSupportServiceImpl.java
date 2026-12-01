package com.smart.evcharging.backend.service.impl;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;
import static com.smart.evcharging.backend.dto.request.AiRequests.MAX_CONTENT_LENGTH;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;

import com.smart.evcharging.backend.dto.request.AiRequests.Send;
import com.smart.evcharging.backend.dto.response.AiResponses.Accepted;
import com.smart.evcharging.backend.dto.response.AiResponses.Message;
import com.smart.evcharging.backend.dto.response.PaginatedResponse;
import com.smart.evcharging.backend.entity.AiConversation;
import com.smart.evcharging.backend.entity.AiMessage;
import com.smart.evcharging.backend.entity.AiMessage.Role;
import com.smart.evcharging.backend.repository.AiRepository;
import com.smart.evcharging.backend.service.AiSupportService;
import com.smart.evcharging.backend.service.ai.AiEventStream;
import com.smart.evcharging.backend.service.ai.AiConfirmationService;
import com.smart.evcharging.backend.service.ai.AiConfirmationService.Decision;
import com.smart.evcharging.backend.entity.AiMessage.Status;
import tools.jackson.databind.ObjectMapper;
import com.smart.evcharging.backend.service.ai.AiGenerationManager;
import com.smart.evcharging.backend.service.ai.AiMessageMapper;
import com.smart.evcharging.backend.service.ai.AiProvider;
import com.smart.evcharging.backend.service.ai.AiSecrets;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.MessageSource;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
@RequiredArgsConstructor
public class AiSupportServiceImpl implements AiSupportService {
    private static final int AUTO_TITLE_LENGTH = 80;
    private final AiRepository repository;
    private final TransactionTemplate transaction;
    private final AiGenerationManager generations;
    private final AiEventStream events;
    private final AiProvider provider;
    private final AiSecrets secrets;
    private final AiMessageMapper mapper;
    private final MessageSource messages;
    private final AiConfirmationService confirmations;
    private final ObjectMapper json;

    @Override
    public AiConversation create(String email, String title, Locale locale) {
        UUID driver = driver(email);
        boolean automatic = title == null || title.isBlank();
        String initial = automatic ? messages.getMessage("ai.conversation.default-title", null, locale)
                : clean(title, 255);
        return repository.create(driver, initial, automatic);
    }

    @Override
    public PaginatedResponse<AiConversation> conversations(String email, Pageable page) {
        return PaginatedResponse.from(repository.conversations(driver(email), page));
    }

    @Override
    public AiConversation conversation(String email, UUID id) {
        return ownedConversation(driver(email), id, false);
    }

    @Override
    public AiConversation rename(String email, UUID id, String title) {
        UUID driver = driver(email);
        return transaction.execute(status -> {
            ownedConversation(driver, id, true);
            return repository.rename(id, clean(title, 255));
        });
    }

    @Override
    public void delete(String email, UUID id) {
        UUID driver = driver(email);
        UUID active = transaction.execute(status -> {
            ownedConversation(driver, id, true);
            UUID assistant = repository.active(id).map(AiMessage::id).orElse(null);
            confirmations.cancelPending(driver,id);
            repository.softDelete(id);
            return assistant;
        });
        if (active != null) generations.cancel(active);
    }

    @Override
    public PaginatedResponse<Message> messages(String email, UUID id, Pageable page) {
        conversation(email, id);
        return PaginatedResponse.from(repository.messages(id, page).map(mapper::view));
    }

    @Override
    public Accepted send(String email, UUID id, Send request) {
        UUID driver = driver(email);
        String content = clean(request.content(), MAX_CONTENT_LENGTH);
        Decision decision = AiConfirmationService.fromUserText(content);
        Generation accepted = Objects.requireNonNull(transaction.execute(status -> {
            ownedConversation(driver, id, true);
            var existing = repository.byRequest(id, request.clientRequestId());
            if (existing.isPresent()) {
                AiMessage user = existing.get();
                if (!user.content().equals(content) || user.inputType() != request.inputType()) {
                    throw new CustomBusinessException(AI_IDEMPOTENCY_CONFLICT, HttpStatus.CONFLICT);
                }
                return new Generation(user, repository.firstReply(user), false, null);
            }
            if (decision == null) requireAvailable(id);
            else if (repository.active(id).isPresent()) throw new CustomBusinessException(AI_ACTIVE, HttpStatus.CONFLICT);
            UUID confirmation = decision == null ? null : confirmations.pendingForText(driver,id).orElse(null);
            AiMessage user = repository.insertUser(id, content, request.inputType(), request.clientRequestId());
            repository.touch(id, title(content));
            return new Generation(user, repository.insertAssistant(user, generations.recoveryDeadline()), true, confirmation);
        }));
        if (accepted.launch() && decision != null && repository.start(accepted.assistant().id())) {
            completeDecision(email, accepted, decision);
            return new Accepted(mapper.view(accepted.user()), mapper.view(repository.message(accepted.assistant().id()).orElseThrow()));
        }
        if (accepted.launch() && decision == null) generations.launch(driver, accepted.user(), accepted.assistant(),
                request.currentLocation() == null ? null : request.currentLocation().freshPoint());
        return new Accepted(mapper.view(accepted.user()), mapper.view(accepted.assistant()));
    }

    private void completeDecision(String email, Generation accepted, Decision decision) {
        var action = accepted.confirmation() == null ? null : confirmations.decide(email,accepted.confirmation(),decision);
        String content = action == null ? "Hiện chưa có thao tác nào để xác nhận." : switch(action.status()) {
            case "COMPLETED" -> "Đã hoàn thành thao tác: " + action.summary();
            case "REJECTED", "CANCELLED" -> "Đã đóng yêu cầu xác nhận.";
            case "EXPIRED" -> "Yêu cầu xác nhận đã hết hạn. Hãy tạo yêu cầu mới.";
            default -> "Thao tác chưa hoàn thành. Hãy kiểm tra trạng thái trong thẻ xác nhận.";
        };
        var metadata=json.createObjectNode().put("confirmation_decision",true).put("speech_text",content);
        if(action!=null) metadata.set("actions",json.valueToTree(java.util.List.of(java.util.Map.of(
            "type","CONFIRM_MUTATION","label","Kết quả thao tác","payload",java.util.Map.of("confirmation_id",action.id())))));
        repository.finish(accepted.assistant().id(),Status.COMPLETED,content,json.writeValueAsString(metadata));
    }

    @Override
    public Message message(String email, UUID id) {
        return mapper.view(ownedMessage(driver(email), id));
    }

    @Override
    public SseEmitter stream(String email, UUID id) {
        UUID driver = driver(email);
        assistant(ownedMessage(driver, id));
        return events.subscribe(id, () -> {
            var message = mapper.view(ownedMessage(driver, id));
            if (message.status().terminal()) return message;
            String partial = generations.partial(id);
            if (partial == null) return mapper.view(ownedMessage(driver, id));
            return new Message(id, message.conversationId(), message.role(), message.status(), partial, null,
                    message.replyToMessageId(), null, message.actions(), null, message.createdAt(),
                    message.updatedAt(), null);
        });
    }

    @Override
    public Message cancel(String email, UUID id) {
        UUID driver = driver(email);
        AiMessage message = assistant(ownedMessage(driver, id));
        if (!message.status().terminal()) generations.cancel(id);
        return mapper.view(ownedMessage(driver, id));
    }

    @Override
    public Message regenerate(String email, UUID id) {
        UUID driver = driver(email);
        Generation next = Objects.requireNonNull(transaction.execute(status -> {
            AiMessage previous = assistant(ownedMessage(driver, id));
            ownedConversation(driver, previous.conversationId(), true);
            if (!previous.status().terminal()) throw new CustomBusinessException(AI_ACTIVE, HttpStatus.CONFLICT);
            if(confirmations.protectedReply(previous.conversationId(),previous.replyToMessageId())) {
                throw new CustomBusinessException("error.ai-confirmation-new-request",HttpStatus.CONFLICT);
            }
            requireAvailable(previous.conversationId());
            AiMessage user = repository.message(previous.replyToMessageId()).orElseThrow(AiSupportServiceImpl::notFound);
            repository.touch(previous.conversationId(), null);
            return new Generation(user, repository.insertAssistant(user, generations.recoveryDeadline()), true, null);
        }));
        generations.launch(driver, next.user(), next.assistant(), null);
        return mapper.view(next.assistant());
    }

    private void requireAvailable(UUID conversationId) {
        provider.requireConfigured();
        if (repository.active(conversationId).isPresent()) throw new CustomBusinessException(AI_ACTIVE, HttpStatus.CONFLICT);
    }

    private UUID driver(String email) {
        return repository.driverId(email).orElseThrow(() -> new CustomBusinessException(AI_FORBIDDEN, HttpStatus.FORBIDDEN));
    }

    private AiConversation ownedConversation(UUID driver, UUID id, boolean lock) {
        return repository.conversation(driver, id, lock).orElseThrow(AiSupportServiceImpl::notFound);
    }

    private AiMessage ownedMessage(UUID driver, UUID id) {
        return repository.ownedMessage(driver, id).orElseThrow(AiSupportServiceImpl::notFound);
    }

    private static AiMessage assistant(AiMessage message) {
        if (message.role() != Role.ASSISTANT) throw notFound();
        return message;
    }

    private String clean(String input, int maxLength) {
        if (input.indexOf(0) >= 0) throw new CustomBusinessException(INVALID_REQUEST, HttpStatus.BAD_REQUEST);
        String text = secrets.redact(input.strip());
        if (text.length() <= maxLength) return text;
        int end = Character.isHighSurrogate(text.charAt(maxLength - 1)) ? maxLength - 1 : maxLength;
        return text.substring(0, end);
    }

    private static String title(String content) {
        String line = content.replaceAll("\\s+", " ").strip();
        int length = line.codePointCount(0, line.length());
        return length <= AUTO_TITLE_LENGTH ? line : line.substring(0, line.offsetByCodePoints(0, AUTO_TITLE_LENGTH)) + "…";
    }

    private static CustomBusinessException notFound() {
        return new CustomBusinessException(NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    private record Generation(AiMessage user, AiMessage assistant, boolean launch, UUID confirmation) {}
}
