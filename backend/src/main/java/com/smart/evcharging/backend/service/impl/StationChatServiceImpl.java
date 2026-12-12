package com.smart.evcharging.backend.service.impl;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;
import static com.smart.evcharging.backend.dto.request.StationChatRequest.Intent.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.StationChatRequest;
import com.smart.evcharging.backend.dto.request.StationFilter;
import com.smart.evcharging.backend.dto.response.StationChatResponse;
import com.smart.evcharging.backend.dto.response.StationChatResponse.StationCard;
import com.smart.evcharging.backend.dto.response.StationResponse;
import com.smart.evcharging.backend.entity.ConnectorType;
import com.smart.evcharging.backend.repository.ConnectorTypeRepository;
import com.smart.evcharging.backend.repository.ConnectorRepository;
import com.smart.evcharging.backend.service.StationChatInterpreter;
import com.smart.evcharging.backend.service.StationChatService;
import com.smart.evcharging.backend.service.StationService;
import jakarta.validation.Validator;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class StationChatServiceImpl implements StationChatService {
    private static final Locale VI = Locale.forLanguageTag("vi-VN");
    private static final int MAX_STATIONS = 5;
    private final StationChatInterpreter interpreter;
    private final StationService stations;
    private final ConnectorTypeRepository types;
    private final ConnectorRepository connectors;
    private final Validator validator;
    private final MessageSource messages;
    private final int perMinute;
    private final Semaphore concurrent = new Semaphore(3);
    private final ArrayDeque<Long> calls = new ArrayDeque<>();

    public StationChatServiceImpl(StationChatInterpreter interpreter, StationService stations,
            ConnectorTypeRepository types, ConnectorRepository connectors, Validator validator, MessageSource messages,
            @Value("${STATION_CHAT_REQUESTS_PER_MINUTE:12}") int perMinute) {
        this.interpreter = interpreter;
        this.stations = stations;
        this.types = types;
        this.connectors = connectors;
        this.validator = validator;
        this.messages = messages;
        this.perMinute = Math.max(1, perMinute);
    }

    @Override
    public StationChatResponse ask(StationChatRequest request) {
        if (!concurrent.tryAcquire()) throw limit();
        StationChatRequest.Interpretation parsed;
        try {
            reserve();
            parsed = interpreter.interpret(request);
        } finally {
            concurrent.release();
        }
        if (parsed == null || !validator.validate(parsed).isEmpty())
            throw new CustomBusinessException(STATION_CHAT_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
        if (parsed.intent() == OUT_OF_SCOPE) return message("station-chat.out-of-scope", request.context());
        var c = parsed.criteria();
        if (parsed.intent() != SEARCH || c == null || !hasFilters(c))
            return message("station-chat.clarify", request.context());
        List<UUID> connectorIds = null;
        if (StringUtils.hasText(c.connectorCode()) || c.currentType() != null) {
            connectorIds = types.findAllByOrderBySortOrderAscNameAsc().stream()
                    .filter(type -> Boolean.TRUE.equals(type.getActive()))
                    .filter(type -> c.currentType() == null || c.currentType().equals(type.getCurrentType()))
                    .filter(type -> !StringUtils.hasText(c.connectorCode())
                            || c.connectorCode().strip().equalsIgnoreCase(type.getCode())
                            || c.connectorCode().strip().equalsIgnoreCase(type.getName()))
                    .map(ConnectorType::getId).toList();
            if (connectorIds.isEmpty()) return message("station-chat.no-connector", c);
        }
        var filter = new StationFilter(clean(c.stationName()), null, c.status(), null, null, clean(c.area()),
                null, null, connectorIds, null, c.minPowerKw(), null, null, c.maxPricePerKwh(),
                null, null, null, null, null, null, null, null, null, null, c.alwaysOpen(), null, null);
        var page = stations.search(filter, PageRequest.of(0, MAX_STATIONS));
        if (page.content().isEmpty()) return message("station-chat.empty", c);
        var codes = connectors.findActiveCodes(page.content().stream().map(StationResponse::id).toList()).stream()
                .collect(Collectors.groupingBy(ConnectorRepository.StationConnectorCode::getStationId,
                        Collectors.mapping(ConnectorRepository.StationConnectorCode::getCode, Collectors.toList())));
        var cards = page.content().stream().map(s -> new StationCard(s.id(), s.name(), s.address(), s.status(),
                s.is24_7(), s.openingTime(), s.closingTime(), s.pricePerKwh(), s.maxPowerKw(),
                codes.getOrDefault(s.id(), List.of()))).toList();
        return new StationChatResponse(messages.getMessage("station-chat.matches",
                new Object[]{page.totalElements(), cards.size()}, VI), cards, c);
    }

    private synchronized void reserve() {
        long now = System.nanoTime();
        while (!calls.isEmpty() && now - calls.peekFirst() >= TimeUnit.MINUTES.toNanos(1)) calls.removeFirst();
        if (calls.size() >= perMinute) throw limit();
        calls.addLast(now);
    }

    private static boolean hasFilters(StationChatRequest.Criteria c) {
        return clean(c.stationName()) != null || clean(c.area()) != null || clean(c.connectorCode()) != null
                || c.currentType() != null || c.status() != null || Boolean.TRUE.equals(c.alwaysOpen())
                || c.minPowerKw() != null || c.maxPricePerKwh() != null;
    }

    private static String clean(String value) {
        return StringUtils.hasText(value) ? value.strip() : null;
    }

    private StationChatResponse message(String code, StationChatRequest.Criteria context) {
        return new StationChatResponse(messages.getMessage(code, null, VI), List.of(), context);
    }

    private static CustomBusinessException limit() {
        return new CustomBusinessException(STATION_CHAT_LIMIT, HttpStatus.TOO_MANY_REQUESTS);
    }
}
