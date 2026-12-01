package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionAlgorithmsTest.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.VietMapProperties;
import java.net.URLDecoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.json.JsonMapper;

class VietMapClientTest {
    final HttpClient http = mock(HttpClient.class);
    final VietMapClient client = new VietMapClient(http, JsonMapper.builder().build(),
            new VietMapProperties("test-only",Duration.ofSeconds(1),Duration.ofSeconds(1)),SETTINGS);

    @SuppressWarnings("unchecked")
    private HttpResponse<String> response(int status, String body) {
        HttpResponse<String> result = mock(HttpResponse.class);
        when(result.statusCode()).thenReturn(status);
        when(result.body()).thenReturn(body);
        return result;
    }

    @Test
    void decodesRouteCoordinateOrderAndUnits() throws Exception {
        doReturn(response(200,"""
                {"code":"OK","paths":[{"distance":215000,"time":7200000,"points":{"coordinates":[[106,10],[108,10]]}}]}
                """)).when(http).send(any(),any(HttpResponse.BodyHandler.class));
        var route = client.route(A,B);
        assertEquals(215,route.distanceKm());
        assertEquals(120,route.minutes());
        assertEquals(List.of(A,B),route.points());
        var req = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http).send(req.capture(),any(HttpResponse.BodyHandler.class));
        assertTrue(query(req.getValue()).contains("point=10.0,106.0&point=10.0,108.0"));
    }

    @Test
    void preservesDirectionalAxesAndRequestsMissingMetricOnly() throws Exception {
        var distances = response(200,"{\"code\":\"OK\",\"distances\":[[1000,null]]}");
        var durations = response(200,"{\"code\":\"OK\",\"durations\":[[120,null]]}");
        var outbound = response(200,"{\"code\":\"OK\",\"distances\":[[3000],[4000]],\"durations\":[[360],[480]]}");
        doReturn(distances,durations,outbound).when(http).send(any(),any(HttpResponse.BodyHandler.class));
        var result = client.matrix(A,B,List.of(A,B));
        assertEquals(6,result.requestedElements());
        assertEquals(1,result.legs().getFirst().inbound().distanceKm());
        assertEquals(2,result.legs().getFirst().inbound().minutes());
        assertEquals(3,result.legs().getFirst().outbound().distanceKm());
        assertNull(result.legs().getLast().inbound());
        var req = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http,times(3)).send(req.capture(),any(HttpResponse.BodyHandler.class));
        assertTrue(query(req.getAllValues().get(0)).contains("sources=0&destinations=1;2&annotation=distance"));
        assertTrue(query(req.getAllValues().get(1)).endsWith("annotation=duration"));
        assertTrue(query(req.getAllValues().get(2)).contains("sources=1;2&destinations=0&annotation=distance"));
    }

    @Test
    void mapsInvalidUnreachableAuthLimitsAndTimeoutToSafeErrors() throws Exception {
        var invalid = response(200,"{}");
        var noRoute = response(200,"{\"code\":\"ZERO_RESULTS\"}");
        var auth = response(423,"test-only");
        var limited = response(429,"test-only");
        doReturn(invalid,noRoute,auth,limited).doThrow(new HttpTimeoutException("test-only"))
                .when(http).send(any(),any(HttpResponse.BodyHandler.class));
        for (int status : List.of(502,422,502,503,504)) {
            var error = assertThrows(CustomBusinessException.class,() -> client.route(A,B));
            assertEquals(status,error.getStatus().value());
            assertFalse(error.getMessage().contains("test-only"));
        }
    }

    @Test
    void resolvesUniquePlaceAndRejectsAmbiguityWithoutSecondCall() throws Exception {
        var ambiguous = response(200, """
                [{"ref_id":"geocode:a","display":"Campus A"},{"ref_id":"geocode:b","display":"Campus B"}]
                """);
        var unique = response(200, """
                [{"ref_id":"geocode:a","display":"Campus A"}]
                """);
        var point = response(200, """
                {"lat":21.0,"lng":105.8}
                """);
        doReturn(ambiguous,unique,point).when(http).send(any(),any(HttpResponse.BodyHandler.class));
        assertEquals(List.of("Campus A","Campus B"),client.resolvePlace("Campus", () -> {}).options());
        var place = client.resolvePlace("Campus A", () -> {});
        assertEquals(21.0,place.point().latitude());
        assertEquals(105.8,place.point().longitude());
        var request = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http,times(3)).send(request.capture(),any(HttpResponse.BodyHandler.class));
        assertEquals("/api/search/v4",request.getAllValues().get(0).uri().getPath());
        assertEquals("/api/place/v4",request.getValue().uri().getPath());
        assertTrue(query(request.getValue()).contains("refid=geocode:a"));
    }

    @Test
    void handlesLocationLimitAndTimeoutWithoutExposingProviderBody() throws Exception {
        doReturn(response(423,"test-only")).doThrow(new HttpTimeoutException("test-only"))
                .when(http).send(any(),any(HttpResponse.BodyHandler.class));
        for (int status : List.of(503,504)) {
            var error = assertThrows(CustomBusinessException.class, () -> client.resolvePlace("Campus", () -> {}));
            assertEquals(status,error.getStatus().value());
            assertFalse(error.getMessage().contains("test-only"));
        }
    }

    private static String query(HttpRequest request) {
        return URLDecoder.decode(request.uri().getRawQuery(),StandardCharsets.UTF_8);
    }
}
