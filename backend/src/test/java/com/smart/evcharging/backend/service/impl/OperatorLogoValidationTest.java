package com.smart.evcharging.backend.service.impl;

import static org.junit.jupiter.api.Assertions.*;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.context.SecurityContextHolder;

class OperatorLogoValidationTest {
    @Test
    void rejectsUnauthenticatedChangesBeforeAccessingStorage() {
        SecurityContextHolder.clearContext();
        var service = new OperatorLogoService(null, null, null);
        assertThrows(CustomBusinessException.class, () -> service.change(java.util.UUID.randomUUID(), null));
    }

    @Test
    void rejectsNonImageContentBeforeCallingCloudinary() {
        var service = new CloudinaryFeedbackImageService("");
        var file = new MockMultipartFile("file", "logo.png", "image/png", new byte[] {1, 2, 3});
        assertThrows(CustomBusinessException.class, () -> service.upload(file, "operator-logos/test"));
    }
}
