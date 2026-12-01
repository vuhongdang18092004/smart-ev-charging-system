package com.smart.evcharging.backend.service.ai;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.AiResponses.Action;
import com.smart.evcharging.backend.dto.response.AiResponses.ActionType;
import com.smart.evcharging.backend.dto.response.AiResponses.NoPayload;
import com.smart.evcharging.backend.dto.response.AiResponses.SearchPayload;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AiToolsTest {
    @Test
    void authorizesOnlyAllowlistedReadOnlyToolsAndChecksCancellation() {
        var arguments = JsonMapper.builder().build().createObjectNode();
        var safe = mock(AiTools.Tool.class);
        var mutation = mock(AiTools.Tool.class);
        when(safe.declaration()).thenReturn(new AiTools.Declaration("read", "Fixture", arguments,
                AiTools.Effect.READ_ONLY, false));
        when(mutation.declaration()).thenReturn(new AiTools.Declaration("mutate", "Fixture", arguments,
                AiTools.Effect.MUTATION, false));
        var tools = new AiTools(List.of(safe, mutation));
        var token = new CancellationToken();
        var request = new AiTools.Invocation(UUID.randomUUID(), UUID.randomUUID(), "fixture-call");
        var result = new AiTools.Result(arguments, List.of());
        when(safe.execute(request, arguments, token)).thenReturn(result);
        assertEquals(List.of("read"), tools.declarations().stream().map(AiTools.Declaration::name).toList());
        assertSame(result, tools.execute("read", request, arguments, token));
        var order = inOrder(safe);
        order.verify(safe).validate(arguments);
        order.verify(safe).authorize(request);
        order.verify(safe).execute(request, arguments, token);
        assertThrows(CustomBusinessException.class, () -> tools.execute("mutate", request, arguments, token));
        token.cancel();
        assertThrows(CancellationException.class, () -> tools.execute("read", request, arguments, token));
        verify(safe, times(1)).execute(request, arguments, token);
    }

    @Test
    void rejectsInvalidActionPayload() {
        assertThrows(IllegalArgumentException.class,
                () -> new Action(ActionType.OPEN_STATION_DETAIL, "Station", new NoPayload()));
        assertThrows(IllegalArgumentException.class,
                () -> new Action(ActionType.OPEN_STATION_SEARCH, "Search", new SearchPayload(null, "Test", 100, 0, 5)));
    }
}
