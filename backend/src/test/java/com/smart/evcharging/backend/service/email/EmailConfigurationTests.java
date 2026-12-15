package com.smart.evcharging.backend.service.email;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.env.PropertiesPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.mail.javamail.JavaMailSender;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class EmailConfigurationTests {
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(EmailConfiguration.class);

    @Test void railwayVariablesResolveThroughApplicationYaml() {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yaml"));
        runner.withInitializer(ctx -> ctx.getEnvironment().getPropertySources()
                        .addLast(new PropertiesPropertySource("yaml", yaml.getObject())))
                .withPropertyValues("MAIL_PROVIDER=gmail-api", "GMAIL_CLIENT_ID=fixture",
                        "GMAIL_CLIENT_SECRET=fixture", "GMAIL_REFRESH_TOKEN=fixture",
                        "GMAIL_SENDER_EMAIL=sender@example.test", "MAIL_USERNAME=", "MAIL_APP_PASSWORD=")
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(EmailDeliveryService.class).hasBean("gmailDelivery");
                    assertThat(ctx.getEnvironment().getProperty("app.mail.gmail.sender-name")).isEqualTo("ChargeOps");
                });
    }

    @Test void defaultSmtpWithoutGoogleCredentials() {
        runner.withBean(JavaMailSender.class, () -> mock(JavaMailSender.class))
                .withPropertyValues("spring.mail.username=sender@example.test", "spring.mail.password=fixture")
                .run(ctx -> assertThat(ctx).hasSingleBean(EmailDeliveryService.class).hasBean("smtpDelivery"));
    }

    @Test void gmailWithoutSmtp() {
        runner.withPropertyValues("app.mail.provider=gmail-api", "app.mail.gmail.sender-email=sender@example.test",
                "app.mail.gmail.sender-name=ChargeOps", "app.mail.gmail.client-id=fixture",
                "app.mail.gmail.client-secret=fixture", "app.mail.gmail.refresh-token=fixture")
                .run(ctx -> assertThat(ctx).hasSingleBean(EmailDeliveryService.class)
                        .hasBean("gmailDelivery").doesNotHaveBean("smtpDelivery"));
    }

    @Test void invalidProviderFailsFast() {
        runner.withPropertyValues("app.mail.provider=unknown")
                .run(ctx -> assertThat(ctx.getStartupFailure()).hasRootCauseMessage("Invalid MAIL_PROVIDER: expected smtp or gmail-api"));
    }

    @Test void missingSmtpPasswordFailsFast() {
        runner.withBean(JavaMailSender.class, () -> mock(JavaMailSender.class))
                .withPropertyValues("spring.mail.username=sender@example.test")
                .run(ctx -> assertThat(ctx.getStartupFailure()).hasRootCauseMessage("Missing email configuration: spring.mail.password"));
    }

    @Test void missingRefreshTokenFailsFast() {
        runner.withPropertyValues("app.mail.provider=gmail-api", "app.mail.gmail.sender-email=sender@example.test",
                "app.mail.gmail.sender-name=ChargeOps", "app.mail.gmail.client-id=fixture",
                "app.mail.gmail.client-secret=fixture")
                .run(ctx -> assertThat(ctx.getStartupFailure()).hasRootCauseMessage("Missing email configuration: app.mail.gmail.refresh-token"));
    }
}
