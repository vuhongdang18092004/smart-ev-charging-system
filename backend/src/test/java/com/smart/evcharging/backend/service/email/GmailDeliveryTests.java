package com.smart.evcharging.backend.service.email;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.io.ByteArrayInputStream;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import static com.smart.evcharging.backend.service.email.EmailDeliveryException.Category.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(OutputCaptureExtension.class)
class GmailDeliveryTests {
    private final HttpClient client = mock(HttpClient.class);
    private final Clock clock = mock(Clock.class);
    private final GmailHttp http = new GmailHttp(client);
    private final GmailAccessTokenService tokens = new GmailAccessTokenService(http, clock, "fixture-id", "test&secret", "test+refresh");
    private final EmailDeliveryService delivery = EmailDeliveryException.logged("gmail-api",
            new GmailApiEmailDeliveryService(http, tokens, "sender@example.test", "ChargeOps"));
    private final List<HttpRequest> requests = new CopyOnWriteArrayList<>();
    private final Queue<CompletableFuture<HttpResponse<String>>> replies = new ConcurrentLinkedQueue<>();
    private final EmailMessage text = new EmailMessage("recipient@example.test", "Mã xác nhận", "Mã thử nghiệm 012345", EmailMessage.Format.TEXT);

    @BeforeEach void setup() {
        when(clock.instant()).thenReturn(Instant.EPOCH);
        when(client.sendAsync(any(), any(HttpResponse.BodyHandler.class))).thenAnswer(call -> {
            requests.add(call.getArgument(0, HttpRequest.class));
            return replies.remove();
        });
    }

    private void reply(int status, String body) {
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(body);
        replies.add(CompletableFuture.completedFuture(response));
    }

    private void token(String value) {
        reply(200, "{\"access_token\":\"" + value + "\",\"expires_in\":3600,\"token_type\":\"Bearer\"}");
    }

    private String body(HttpRequest request) throws Exception {
        var subscriber = HttpResponse.BodySubscribers.ofByteArray();
        request.bodyPublisher().orElseThrow().subscribe(new Flow.Subscriber<ByteBuffer>() {
            public void onSubscribe(Flow.Subscription sub) { subscriber.onSubscribe(sub); }
            public void onNext(ByteBuffer item) { subscriber.onNext(List.of(item)); }
            public void onError(Throwable error) { subscriber.onError(error); }
            public void onComplete() { subscriber.onComplete(); }
        });
        return new String(subscriber.getBody().toCompletableFuture().get(1, TimeUnit.SECONDS), StandardCharsets.UTF_8);
    }

    @ParameterizedTest @EnumSource(EmailMessage.Format.class)
    void mimeAndAuthorization(EmailMessage.Format format) throws Exception {
        token("first");
        reply(200, "{\"id\":\"123abc\"}");
        String content = format == EmailMessage.Format.HTML ? "<b>Đã thanh toán</b>" : text.body();
        delivery.send(new EmailMessage(text.recipient(), text.subject(), content, format));
        var oauth = requests.getFirst();
        assertEquals("https://oauth2.googleapis.com/token", oauth.uri().toString());
        assertEquals("application/x-www-form-urlencoded", oauth.headers().firstValue("Content-Type").orElseThrow());
        assertEquals("grant_type=refresh_token&client_id=fixture-id&client_secret=test%26secret&refresh_token=test%2Brefresh", body(oauth));
        var send = requests.getLast();
        assertEquals("POST", send.method());
        assertEquals("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", send.uri().toString());
        assertEquals("Bearer first", send.headers().firstValue("Authorization").orElseThrow());
        String raw = new tools.jackson.databind.json.JsonMapper().readTree(body(send)).path("raw").asString();
        assertTrue(raw.matches("[a-zA-Z0-9_-]+"));
        var mime = new MimeMessage(Session.getInstance(new Properties()),
                new ByteArrayInputStream(Base64.getUrlDecoder().decode(raw)));
        assertEquals("ChargeOps <sender@example.test>", mime.getFrom()[0].toString());
        assertEquals(text.recipient(), mime.getAllRecipients()[0].toString());
        assertEquals(text.subject(), mime.getSubject());
        assertEquals(content, mime.getContent().toString().strip());
        assertTrue(mime.isMimeType(format == EmailMessage.Format.TEXT ? "text/plain" : "text/html"));
    }

    @Test void concurrentReuseAndRefreshAtMargin() throws Exception {
        token("one");
        token("two");
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var ready = new CountDownLatch(1);
            var calls = new ArrayList<Future<String>>();
            for (int i = 0; i < 20; i++) calls.add(pool.submit(() -> { ready.await(); return tokens.token(); }));
            ready.countDown();
            for (var call : calls) assertEquals("one", call.get(5, TimeUnit.SECONDS));
        }
        assertEquals(1, requests.size());
        when(clock.instant()).thenReturn(Instant.EPOCH.plusSeconds(3540));
        assertEquals("two", tokens.token());
        tokens.invalidate("one");
        assertEquals("two", tokens.token());
        assertEquals(2, requests.size());
    }

    @ParameterizedTest @ValueSource(strings = {"invalid_client", "invalid_grant"})
    void rejectedCredentialsStopRefresh(String error, CapturedOutput output) {
        reply(400, "{\"error\":\"" + error + "\",\"error_description\":\"private-detail\"}");
        for (int i = 0; i < 2; i++) {
            var failure = assertThrows(EmailDeliveryException.class, () -> delivery.send(text));
            assertEquals(error.toUpperCase(Locale.ROOT), failure.category.name());
        }
        assertEquals(1, requests.size());
        assertFalse(output.getAll().contains("private-detail"));
    }

    @ParameterizedTest @ValueSource(strings = {"{}", "bad", "{\"access_token\":\"x\",\"expires_in\":0}",
            "{\"access_token\":\"x\",\"expires_in\":\"3600\"}", "{\"expires_in\":3600}"})
    void invalidTokenResponse(String body) {
        reply(200, body);
        assertEquals(INVALID_RESPONSE, assertThrows(EmailDeliveryException.class, tokens::token).category);
    }

    @ParameterizedTest @ValueSource(ints = {200, 401})
    void onlyOneRetryOnUnauthorized(int status) {
        token("one");
        reply(401, "{}");
        token("two");
        reply(status, "{\"id\":\"abc\"}");
        if (status == 200) delivery.send(text);
        else assertEquals(AUTHENTICATION, assertThrows(EmailDeliveryException.class, () -> delivery.send(text)).category);
        assertEquals(4, requests.size());
        assertEquals("Bearer two", requests.getLast().headers().firstValue("Authorization").orElseThrow());
    }

    @ParameterizedTest @CsvSource({"400,INVALID_REQUEST","403,PERMISSION_DENIED","429,QUOTA",
            "503,UNAVAILABLE","200,INVALID_RESPONSE"})
    void noRetryOrSensitiveLogs(int status, String category, CapturedOutput output) {
        token("private-access");
        reply(status, "{\"detail\":\"private-response\"}");
        var failure = assertThrows(EmailDeliveryException.class, () -> delivery.send(text));
        assertEquals(category, failure.category.name());
        assertEquals(2, requests.size());
        assertTrue(output.getAll().contains("category=" + category));
        for (var secret : List.of("private-access", "private-response", "test&secret", "test+refresh",
                "Authorization", "012345", text.recipient(), text.subject())) assertFalse(output.getAll().contains(secret));
    }

    @Test void oauthTimeout() {
        replies.add(CompletableFuture.failedFuture(new HttpTimeoutException("fixture")));
        assertEquals(READ_TIMEOUT, assertThrows(EmailDeliveryException.class, tokens::token).category);
    }

    @Test void connectionTimeoutIsDistinctFromUnknownOutcome() {
        token("first");
        replies.add(CompletableFuture.failedFuture(new HttpConnectTimeoutException("fixture")));
        assertEquals(CONNECT_TIMEOUT, assertThrows(EmailDeliveryException.class, () -> delivery.send(text)).category);
        assertEquals(2, requests.size());
    }

    @Test void quotaForbiddenIsDistinctFromPermissionDenied() {
        token("first");
        reply(403, "{\"error\":{\"errors\":[{\"reason\":\"userRateLimitExceeded\"}]}}");
        assertEquals(QUOTA, assertThrows(EmailDeliveryException.class, () -> delivery.send(text)).category);
        assertEquals(2, requests.size());
    }

    @Test void malformedMessageIdDoesNotConfirmAcceptance() {
        token("first");
        reply(200, "{\"id\":\"not an id\"}");
        assertEquals(INVALID_RESPONSE, assertThrows(EmailDeliveryException.class, () -> delivery.send(text)).category);
        assertEquals(2, requests.size());
    }

    @Test void uncertainSendIsNotRetried() {
        token("first");
        replies.add(CompletableFuture.failedFuture(new HttpTimeoutException("fixture")));
        assertEquals(DELIVERY_UNKNOWN, assertThrows(EmailDeliveryException.class, () -> delivery.send(text)).category);
        assertEquals(2, requests.size());
    }

    @Test void headerInjectionIsRejectedBeforeAnyRequest() {
        for (var email : List.of(new EmailMessage("x@example.test\r\nBcc: y@example.test", "a", "b", text.format()),
                new EmailMessage(text.recipient(), "test\nCc: y@example.test", "b", text.format()))) {
            assertEquals(INVALID_REQUEST, assertThrows(EmailDeliveryException.class, () -> delivery.send(email)).category);
        }
        assertTrue(requests.isEmpty());
    }
}
