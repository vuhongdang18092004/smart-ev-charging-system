package com.smart.evcharging.backend.service.ai;

import static com.smart.evcharging.backend.common.constants.ErrorCodes.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.AiProperties;
import com.smart.evcharging.backend.entity.AiMessage.Role;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.json.JsonMapper;

class GeminiClientTest {
    private static final String FAKE_KEY = "test-only-key-no-quota";
    private static final AiProvider.Context CONTEXT = new AiProvider.Context("Instruction",
            List.of(new AiProvider.Turn(Role.USER, "Explain charging")));
    private final HttpClient http = mock(HttpClient.class);
    private final GeminiClient client = new GeminiClient(properties(FAKE_KEY), JsonMapper.builder().build(), http,
            URI.create("https://provider.example.test/v1beta/models/"));

    @Test
    void readsSseFramesAndSkipsThoughtParts() throws Exception {
        List<String> chunks = new ArrayList<>();
        client.parse(bytes("""
                : comment

                data: {"candidates":[{"content":{"parts":[{"text":"hidden","thought":true},{"text":"CCS2 "}]}}]}

                data: {"candidates":[{"content":{"parts":[{"text":"charging"}]},"finishReason":"STOP"}]}

                """), new CancellationToken(), chunks::add);
        assertEquals(List.of("CCS2 ", "charging"), chunks);
    }

    @Test
    void streamingRequestPutsCredentialInHeaderAndClassifiesRateLimit() throws Exception {
        @SuppressWarnings("unchecked")
        HttpResponse<InputStream> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(429);
        when(response.body()).thenReturn(bytes("private upstream response"));
        when(http.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
                .thenReturn(response);
        var error = assertThrows(CustomBusinessException.class, () -> client.stream(CONTEXT, new CancellationToken(), failDelta()));
        assertEquals(AI_UPSTREAM_LIMIT, error.getCode());
        var request = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http).send(request.capture(), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any());
        assertEquals(FAKE_KEY, request.getValue().headers().firstValue("x-goog-api-key").orElseThrow());
        assertEquals("https://provider.example.test/v1beta/models/gemini-test:streamGenerateContent?alt=sse",
                request.getValue().uri().toString());
    }

    @Test
    void classifiesInvalidApiKeyWithoutExposingProviderResponse() throws Exception {
        @SuppressWarnings("unchecked")
        HttpResponse<InputStream> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(400);
        when(response.body()).thenReturn(bytes("""
                {"error":{"details":[{"reason":"API_KEY_INVALID"}],"message":"provider-specific details"}}
                """));
        when(http.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
                .thenReturn(response);
        assertEquals(AI_UPSTREAM_AUTH, assertThrows(CustomBusinessException.class,
                () -> client.stream(CONTEXT, new CancellationToken(), failDelta())).getMessage());
    }

    @Test
    void classifiesTimeoutAndMissingConfiguration() throws Exception {
        when(http.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
                .thenThrow(new HttpTimeoutException("provider-specific details"));
        assertEquals(AI_TIMEOUT, assertThrows(CustomBusinessException.class,
                () -> client.stream(CONTEXT, new CancellationToken(), failDelta())).getCode());
        var disabled = new GeminiClient(properties(""), JsonMapper.builder().build(), http, URI.create("https://provider.example.test/"));
        assertEquals(AI_NOT_CONFIGURED, assertThrows(CustomBusinessException.class, disabled::requireConfigured).getCode());
    }

    @Test
    void rejectsUnregisteredCallsAndTruncatedStreams() {
        assertEquals(AI_TOOL_UNAVAILABLE, assertThrows(CustomBusinessException.class, () -> client.parse(bytes("""
                data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"arbitrary_method"}}]}}]}

                """), new CancellationToken(), failDelta())).getCode());
        assertEquals(AI_UPSTREAM, assertThrows(CustomBusinessException.class, () -> client.parse(bytes(""),
                new CancellationToken(), failDelta())).getCode());
    }

    @Test
    void executesMultipleCorrelatedCallsBeforeStreamingFinalText() throws Exception {
        @SuppressWarnings("unchecked")
        HttpResponse<InputStream> tools = mock(HttpResponse.class);
        @SuppressWarnings("unchecked")
        HttpResponse<InputStream> answer = mock(HttpResponse.class);
        when(tools.statusCode()).thenReturn(200);
        when(answer.statusCode()).thenReturn(200);
        when(tools.body()).thenReturn(bytes("""
                data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"search_stations","id":"one","args":{}},"thoughtSignature":"keep"},{"functionCall":{"name":"get_station_details","id":"two","args":{"result_number":1}}}]},"finishReason":"STOP"}]}

                """));
        when(answer.body()).thenReturn(bytes("""
                data: {"candidates":[{"content":{"parts":[{"text":"Final"}]},"finishReason":"STOP"}]}

                """));
        when(http.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
                .thenReturn(tools, answer);
        var mapper = JsonMapper.builder().build();
        List<String> calls = new ArrayList<>();
        List<String> text = new ArrayList<>();
        var context = new AiProvider.Context(CONTEXT.instruction(), CONTEXT.turns(), List.of(),
                (name, id, arguments) -> {
                    calls.add(name + ":" + id);
                    return mapper.createObjectNode().put("status", "SUCCESS");
                });
        client.stream(context, new CancellationToken(), text::add);
        assertEquals(List.of("search_stations:one", "get_station_details:two"), calls);
        assertEquals(List.of("Final"), text);
    }

    static AiProperties properties(String key) {
        return new AiProperties(key, "gemini-test", 1, 2, 8, 3, 15000, 256, 8);
    }

    private static InputStream bytes(String data) {
        return new ByteArrayInputStream(data.getBytes(StandardCharsets.UTF_8));
    }

    private static java.util.function.Consumer<String> failDelta() {
        return text -> fail("Unexpected delta");
    }
}
