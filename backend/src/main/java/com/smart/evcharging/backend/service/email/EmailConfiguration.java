package com.smart.evcharging.backend.service.email;

import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.mail.javamail.JavaMailSender;

@Configuration(proxyBeanMethods = false)
public class EmailConfiguration {
    private final Environment env;

    public EmailConfiguration(Environment env) {
        this.env = env;
        String provider = env.getProperty("app.mail.provider", "smtp");
        if (!"smtp".equals(provider) && !"gmail-api".equals(provider)) {
            throw new IllegalStateException("Invalid MAIL_PROVIDER: expected smtp or gmail-api");
        }
    }

    private String required(String name) {
        String value = env.getProperty(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Missing email configuration: " + name);
        }
        return value;
    }

    @Bean
    @ConditionalOnProperty(name = "app.mail.provider", havingValue = "smtp", matchIfMissing = true)
    EmailDeliveryService smtpDelivery(JavaMailSender sender) {
        String from = required("spring.mail.username");
        EmailMessage.checkAddress(from);
        if (env.getProperty("spring.mail.properties.mail.smtp.auth", Boolean.class, true)) {
            required("spring.mail.password");
        }
        return EmailDeliveryException.logged("smtp", new SmtpEmailDeliveryService(sender, from));
    }

    @Bean
    @ConditionalOnProperty(name = "app.mail.provider", havingValue = "gmail-api")
    EmailDeliveryService gmailDelivery() {
        String from = required("app.mail.gmail.sender-email");
        String name = required("app.mail.gmail.sender-name");
        EmailMessage.checkAddress(from);
        EmailMessage.checkHeader(name);
        String clientId = required("app.mail.gmail.client-id");
        String secret = required("app.mail.gmail.client-secret");
        String refresh = required("app.mail.gmail.refresh-token");
        var http = new GmailHttp(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build());
        var tokens = new GmailAccessTokenService(http, Clock.systemUTC(), clientId, secret, refresh);
        return EmailDeliveryException.logged("gmail-api",
                new GmailApiEmailDeliveryService(http, tokens, from, name));
    }
}
