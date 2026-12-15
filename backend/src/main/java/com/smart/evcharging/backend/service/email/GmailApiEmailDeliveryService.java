package com.smart.evcharging.backend.service.email;

import jakarta.mail.Message;
import jakarta.mail.MessagingException;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.Properties;

import static com.smart.evcharging.backend.service.email.EmailDeliveryException.Category.*;

final class GmailApiEmailDeliveryService implements EmailDeliveryService {
    private final GmailHttp http;
    private final GmailAccessTokenService tokens;
    private final String from;
    private final String name;

    GmailApiEmailDeliveryService(GmailHttp http, GmailAccessTokenService tokens, String from, String name) {
        this.http = http;
        this.tokens = tokens;
        this.from = from;
        this.name = name;
    }

    @Override public void send(EmailMessage email) {
        String body = "{\"raw\":\"" + raw(email) + "\"}";
        for (int attempt = 0; attempt < 2; attempt++) {
            String token = tokens.token();
            try {
                var id = http.post(body, token).path("id");
                if (!id.isString() || !id.asString().matches("[A-Za-z0-9_-]+")) {
                    throw new EmailDeliveryException(INVALID_RESPONSE, 200);
                }
                return;
            } catch (EmailDeliveryException ex) {
                if (ex.category != AUTHENTICATION) throw ex;
                tokens.invalidate(token);
                if (attempt == 1) throw ex;
            }
        }
    }

    private String raw(EmailMessage email) {
        try {
            var mime = new MimeMessage(Session.getInstance(new Properties()));
            mime.setFrom(new InternetAddress(from, name, "UTF-8"));
            mime.setRecipient(Message.RecipientType.TO, new InternetAddress(email.recipient(), true));
            mime.setSubject(email.subject(), "UTF-8");
            mime.setText(email.body(), "UTF-8", email.format() == EmailMessage.Format.HTML ? "html" : "plain");
            var bytes = new ByteArrayOutputStream();
            mime.writeTo(bytes);
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes.toByteArray());
        } catch (MessagingException | IOException ignored) {
            throw new EmailDeliveryException(INVALID_REQUEST, 0);
        }
    }
}
