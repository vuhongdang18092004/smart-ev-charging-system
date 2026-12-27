package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.FeedbackImageResponse;
import com.smart.evcharging.backend.service.FeedbackImageService;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

@Service
public class CloudinaryFeedbackImageService implements FeedbackImageService {
    private static final long MAX_BYTES = 5 * 1024 * 1024;
    private final String configuration;
    private final RestClient client;

    @Autowired
    public CloudinaryFeedbackImageService(@Value("${app.cloudinary-url}") String configuration) {
        this(configuration, cloudinaryClient());
    }

    CloudinaryFeedbackImageService(String configuration, RestClient client) {
        this.configuration = configuration;
        this.client = client;
    }

    private static RestClient cloudinaryClient() {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(15));
        return RestClient.builder().requestFactory(factory).build();
    }

    @Override
    public FeedbackImageResponse upload(MultipartFile file) {
        return upload(file, null);
    }

    public FeedbackImageResponse upload(MultipartFile file, String publicId) {
        if (file.isEmpty()) throw invalidImage();
        if (file.getSize() > MAX_BYTES) {
            throw new CustomBusinessException(ErrorCodes.FEEDBACK_IMAGE_TOO_LARGE, HttpStatus.PAYLOAD_TOO_LARGE);
        }
        try {
            byte[] bytes = file.getBytes();
            String format = imageFormat(bytes);
            URI account = URI.create(configuration);
            String userInfo = account.getUserInfo();
            String cloud = account.getHost();
            if (!"cloudinary".equals(account.getScheme()) || cloud == null || !cloud.matches("[a-z0-9-]+")
                    || userInfo == null) throw uploadFailed();
            String[] credentials = userInfo.split(":", 2);
            if (credentials.length != 2 || credentials[0].isBlank() || credentials[1].isBlank()) throw uploadFailed();

            String timestamp = Long.toString(Instant.now().getEpochSecond());
            String signature = sign((publicId == null ? "" : "public_id=" + publicId + "&")
                    + "timestamp=" + timestamp + credentials[1]);
            var body = new LinkedMultiValueMap<String, Object>();
            var headers = new HttpHeaders();
            headers.setContentDisposition(ContentDisposition.formData()
                    .name("file").filename("feedback." + format).build());
            headers.setContentType(MediaType.parseMediaType("image/" + format));
            body.add("file", new HttpEntity<>(new ByteArrayResource(bytes), headers));
            if (publicId != null) body.add("public_id", publicId);
            body.add("api_key", credentials[0]);
            body.add("timestamp", timestamp);
            body.add("signature", signature);
            JsonNode response = client.post().uri("https://api.cloudinary.com/v1_1/{cloud}/image/upload", cloud)
                    .contentType(MediaType.MULTIPART_FORM_DATA).body(body).retrieve().body(JsonNode.class);
            String url = response == null ? "" : response.path("secure_url").asText("");
            if (!url.startsWith("https://res.cloudinary.com/" + cloud + "/image/upload/") || url.length() > 500) {
                throw uploadFailed();
            }
            return new FeedbackImageResponse(url);
        } catch (IOException | IllegalArgumentException | RestClientException exception) {
            throw uploadFailed();
        }
    }

    public void deleteOperatorLogo(String url) {
        if (url == null) return;
        try {
            URI account = URI.create(configuration);
            String cloud = account.getHost();
            String[] credentials = account.getUserInfo().split(":", 2);
            if (cloud == null || credentials.length != 2) return;
            String prefix = "https://res.cloudinary.com/" + cloud + "/image/upload/";
            if (!url.startsWith(prefix)) return;
            var match = java.util.regex.Pattern.compile("(?:v[0-9]+/)?(operator-logos/[0-9a-f-]{36})(?:\\.[a-zA-Z0-9]+)?")
                    .matcher(url.substring(prefix.length()));
            if (!match.matches()) return;
            String publicId = match.group(1);
            String timestamp = Long.toString(Instant.now().getEpochSecond());
            var body = new LinkedMultiValueMap<String, String>();
            body.add("public_id", publicId);
            body.add("timestamp", timestamp);
            body.add("api_key", credentials[0]);
            body.add("signature", sign("public_id=" + publicId + "&timestamp=" + timestamp + credentials[1]));
            client.post().uri("https://api.cloudinary.com/v1_1/{cloud}/image/destroy", cloud)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(body).retrieve().toBodilessEntity();
        } catch (RuntimeException exception) {
            org.slf4j.LoggerFactory.getLogger(getClass()).warn("Could not remove previous operator logo");
        }
    }

    private static String imageFormat(byte[] data) {
        String header = HexFormat.of().formatHex(data, 0, Math.min(data.length, 12));
        if (header.startsWith("ffd8ff")) return "jpeg";
        if (header.startsWith("89504e470d0a1a0a")) return "png";
        if (header.startsWith("52494646") && header.endsWith("57454250") && header.length() == 24) return "webp";
        throw invalidImage();
    }

    private static String sign(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw uploadFailed();
        }
    }

    private static CustomBusinessException invalidImage() {
        return new CustomBusinessException(ErrorCodes.FEEDBACK_IMAGE_INVALID, HttpStatus.BAD_REQUEST);
    }

    private static CustomBusinessException uploadFailed() {
        return new CustomBusinessException(ErrorCodes.FEEDBACK_UPLOAD_FAILED, HttpStatus.BAD_GATEWAY);
    }
}
