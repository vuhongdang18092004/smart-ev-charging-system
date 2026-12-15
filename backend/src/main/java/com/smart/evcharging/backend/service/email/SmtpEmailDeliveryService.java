package com.smart.evcharging.backend.service.email;

import jakarta.mail.MessagingException;
import java.nio.charset.StandardCharsets;
import org.springframework.mail.MailAuthenticationException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;

import static com.smart.evcharging.backend.service.email.EmailDeliveryException.Category.*;

final class SmtpEmailDeliveryService implements EmailDeliveryService {
    private final JavaMailSender mail;
    private final String from;

    SmtpEmailDeliveryService(JavaMailSender mail, String from) {
        this.mail = mail;
        this.from = from;
    }

    @Override public void send(EmailMessage email) {
        try {
            if (email.format() == EmailMessage.Format.TEXT) {
                var message = new SimpleMailMessage();
                message.setFrom(from);
                message.setTo(email.recipient());
                message.setSubject(email.subject());
                message.setText(email.body());
                mail.send(message);
            } else {
                var message = mail.createMimeMessage();
                var helper = new MimeMessageHelper(message, StandardCharsets.UTF_8.name());
                helper.setFrom(from);
                helper.setTo(email.recipient());
                helper.setSubject(email.subject());
                helper.setText(email.body(), true);
                mail.send(message);
            }
        } catch (MailAuthenticationException ignored) {
            throw new EmailDeliveryException(AUTHENTICATION, 0);
        } catch (MessagingException ignored) {
            throw new EmailDeliveryException(INVALID_REQUEST, 0);
        }
    }
}
