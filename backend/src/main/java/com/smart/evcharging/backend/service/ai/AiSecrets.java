package com.smart.evcharging.backend.service.ai;

import com.smart.evcharging.backend.config.AiProperties;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class AiSecrets {
    private static final String REDACTED = "[redacted]";
    private static final Pattern CREDENTIAL = Pattern.compile(
            "(?i)(\\b(?:bearer|basic)\\s+|\\b(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|password|otp|jwt)[\"']?\\s*[:=]\\s*[\"']?)[^\\s\"'&,;]+");
    private static final Pattern TOKENS = Pattern.compile(
            "(?:eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+|AIza[A-Za-z0-9_-]{20,})");
    private final String configuredKey;

    public AiSecrets(AiProperties properties) {
        configuredKey = properties.apiKey();
    }

    public String redact(String text) {
        String safe = configuredKey == null || configuredKey.isBlank() ? text : text.replace(configuredKey, REDACTED);
        return TOKENS.matcher(CREDENTIAL.matcher(safe).replaceAll("$1" + REDACTED)).replaceAll(REDACTED);
    }

    public Output output(Consumer<String> sink) {
        return new Output(sink);
    }

    // Keep unfinished words and credential prefixes together across provider chunk boundaries.
    public final class Output {
        private static final int MAX_UNBROKEN_CHARS = 4096;
        private static final Pattern CREDENTIAL_PREFIX = Pattern.compile(
                "(?i).*\\b(?:bearer|basic|api(?:[_ -]?key)?|access(?:[_ -]?token)?|refresh(?:[_ -]?token)?|password|otp|jwt)[\"']?\\s*[:=]?\\s*[\"']?\\s*$",
                Pattern.DOTALL);
        private final StringBuilder buffer = new StringBuilder();
        private final Consumer<String> sink;
        private boolean droppingWord;

        private Output(Consumer<String> sink) {
            this.sink = sink;
        }

        public void append(String chunk) {
            for (int index = 0; index < chunk.length(); index++) {
                char next = chunk.charAt(index);
                if (droppingWord && !Character.isWhitespace(next)) continue;
                droppingWord = false;
                buffer.append(next);
                if (Character.isWhitespace(next) && !CREDENTIAL_PREFIX.matcher(buffer).matches()) flush();
                else if (buffer.length() > MAX_UNBROKEN_CHARS) {
                    buffer.setLength(0);
                    sink.accept(REDACTED);
                    droppingWord = true;
                }
            }
        }

        public void flush() {
            if (buffer.isEmpty()) return;
            sink.accept(redact(buffer.toString()));
            buffer.setLength(0);
        }
    }
}
