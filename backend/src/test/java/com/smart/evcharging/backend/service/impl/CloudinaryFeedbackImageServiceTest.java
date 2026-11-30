package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import java.util.HexFormat;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class CloudinaryFeedbackImageServiceTest {
    private final CloudinaryFeedbackImageService service = new CloudinaryFeedbackImageService("");

    @Test
    void rejectsAnEmptyFileAndNonImageBytesRegardlessOfMimeType() {
        assertRejected(ErrorCodes.FEEDBACK_IMAGE_INVALID, new byte[0]);
        assertRejected(ErrorCodes.FEEDBACK_IMAGE_INVALID, new byte[]{1, 2, 3});
    }

    @Test
    void rejectsOversizedFiles() {
        assertRejected(ErrorCodes.FEEDBACK_IMAGE_TOO_LARGE, new byte[5 * 1024 * 1024 + 1]);
    }

    @Test
    void returnsServiceErrorWhenCloudinaryIsNotConfigured() {
        assertRejected(ErrorCodes.FEEDBACK_UPLOAD_FAILED, HexFormat.of().parseHex("89504e470d0a1a0a"));
    }

    @Test
    void postsMultipartWithSignatureAndReturnsSecureUrl() {
        var builder = RestClient.builder();
        var server = MockRestServiceServer.bindTo(builder).build();
        var uploader = new CloudinaryFeedbackImageService("cloudinary://123:fixture-secret@fixture", builder.build());
        String url = "https://res.cloudinary.com/fixture/image/upload/v1/test.png";
        server.expect(requestTo("https://api.cloudinary.com/v1_1/fixture/image/upload"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.MULTIPART_FORM_DATA))
                .andExpect(content().string(containsString("name=\"file\"")))
                .andExpect(content().string(containsString("name=\"signature\"")))
                .andRespond(withSuccess("{\"secure_url\":\"" + url + "\"}", MediaType.APPLICATION_JSON));
        var image = new MockMultipartFile("file", "sample.png", "image/png",
                HexFormat.of().parseHex("89504e470d0a1a0a"));
        assertEquals(url, uploader.upload(image).url());
        server.verify();
    }

    private void assertRejected(String code, byte[] bytes) {
        var image = new MockMultipartFile("file", "feedback.png", "image/png", bytes);
        assertEquals(code, assertThrows(CustomBusinessException.class, () -> service.upload(image)).getCode());
    }
}
