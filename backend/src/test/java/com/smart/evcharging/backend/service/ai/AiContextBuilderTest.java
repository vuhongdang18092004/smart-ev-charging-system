package com.smart.evcharging.backend.service.ai;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.entity.AiMessage;
import com.smart.evcharging.backend.entity.AiMessage.Role;
import com.smart.evcharging.backend.entity.AiMessage.Status;
import com.smart.evcharging.backend.repository.AiRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AiContextBuilderTest {
    private final AiRepository repository = mock(AiRepository.class);
    private final AiSecrets secrets = new AiSecrets(GeminiClientTest.properties("fixture-secret"));
    private final AiContextBuilder builder = new AiContextBuilder(repository, GeminiClientTest.properties(""), secrets);

    @Test
    void limitsHistoryAndRedactsCredentials() {
        var current = message(Role.USER, "token question password: private");
        when(repository.historyBefore(current, 2)).thenReturn(List.of(
                message(Role.ASSISTANT, "previous response"), message(Role.USER, "previous question")));
        var context = builder.build(current);
        assertEquals(List.of("previous question", "previous response", "token question password: [redacted]"),
                context.turns().stream().map(AiProvider.Turn::text).toList());
        verify(repository).historyBefore(current, 2);
    }

    @Test
    void dropsOldTurnsOutsideTokenBudgetAndKeepsLatest() {
        var current = message(Role.USER, "latest");
        when(repository.historyBefore(current, 2)).thenReturn(List.of(message(Role.USER, "x".repeat(15000))));
        assertEquals(List.of(new AiProvider.Turn(Role.USER, "latest")), builder.build(current).turns());
    }

    @Test
    void redactsCredentialsSplitAcrossProviderChunks() {
        var text = new StringBuilder();
        var output = secrets.output(text::append);
        output.append("Safe phrase ");
        assertEquals("Safe phrase ", text.toString());
        output.append("API ");
        output.append("key: fixture-");
        output.append("secret and Bearer eyJhb");
        output.append("Gci.eyJ1.invalid. next");
        output.flush();
        assertFalse(text.toString().contains("fixture-secret"));
        assertFalse(text.toString().contains("eyJhb"));
        assertTrue(text.toString().endsWith("next"));
    }

    private static AiMessage message(Role role, String content) {
        return new AiMessage(UUID.randomUUID(), UUID.randomUUID(), 1, role, content, null, null,
                Status.COMPLETED, null, null, null, null, null);
    }
}
