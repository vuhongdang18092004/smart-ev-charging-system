package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.response.FeedbackImageResponse;
import org.springframework.web.multipart.MultipartFile;

public interface FeedbackImageService {
    FeedbackImageResponse upload(MultipartFile file);
}
