package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.DomainValues;
import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.OperatorResponse;
import com.smart.evcharging.backend.repository.OperatorProfileRepository;
import com.smart.evcharging.backend.repository.UserAccountRepository;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class OperatorLogoService {
    private final OperatorProfileRepository profiles;
    private final UserAccountRepository users;
    private final CloudinaryFeedbackImageService images;

    @Transactional(readOnly = true)
    public OperatorResponse self() {
        var id = users.findLoginId(SecurityContextHolder.getContext().getAuthentication().getName())
                .orElseThrow(() -> failure(HttpStatus.FORBIDDEN));
        return response(profiles.findById(id).orElseThrow(() -> failure(HttpStatus.NOT_FOUND)));
    }

    @Transactional
    public OperatorResponse change(UUID id, MultipartFile file) {
        var profile = authorizedProfile(id);
        String next = file == null ? null : images.upload(file, "operator-logos/" + UUID.randomUUID()).url();
        return saveLogo(profile, next, file != null);
    }

    @Transactional
    public OperatorResponse changeUrl(UUID id, String url) {
        try {
            var uri = java.net.URI.create(url);
            if (url.length() > 500 || uri.getHost() == null || uri.getUserInfo() != null
                    || !("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new CustomBusinessException(ErrorCodes.INVALID_REQUEST, HttpStatus.BAD_REQUEST);
        }
        return saveLogo(authorizedProfile(id), url, false);
    }

    private com.smart.evcharging.backend.entity.OperatorProfile authorizedProfile(UUID id) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        boolean admin = auth != null && auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
        if (!admin) {
            var owner = auth == null ? null : users.findLoginId(auth.getName()).orElse(null);
            if (owner == null || !owner.equals(id) || auth.getAuthorities().stream()
                    .noneMatch(a -> a.getAuthority().equals("ROLE_OPERATOR"))) throw failure(HttpStatus.FORBIDDEN);
        }
        users.lockByIdAndRole(id, DomainValues.OPERATOR).orElseThrow(() -> failure(HttpStatus.NOT_FOUND));
        return profiles.findById(id).orElseThrow(() -> failure(HttpStatus.NOT_FOUND));
    }

    private OperatorResponse saveLogo(com.smart.evcharging.backend.entity.OperatorProfile profile,
            String next, boolean uploaded) {
        String previous = profile.getLogoUrl();
        if (java.util.Objects.equals(previous, next)) return response(profile);
        boolean shared = previous != null && profiles.existsByLogoUrlAndUserIdNot(previous, profile.getUserId());
        profile.setLogoUrl(next);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int status) {
                if (status == STATUS_COMMITTED) {
                    if (!shared) images.deleteOperatorLogo(previous);
                } else if (uploaded) images.deleteOperatorLogo(next);
            }
        });
        return response(profile);
    }

    private static OperatorResponse response(com.smart.evcharging.backend.entity.OperatorProfile profile) {
        var user = profile.getUser();
        var brands = user.getAllowedBrands().stream().sorted(java.util.Comparator.comparing(b -> b.getName()))
                .map(b -> new com.smart.evcharging.backend.dto.response.BrandSummaryResponse(b.getId(), b.getName(), b.getType())).toList();
        return new OperatorResponse(user.getId(), user.getName(), user.getEmail(), profile.getAccessType(),
                user.getStatus(), profile.getApiEndpoint(), brands, profile.getLogoUrl());
    }

    private static CustomBusinessException failure(HttpStatus status) {
        return new CustomBusinessException(status == HttpStatus.FORBIDDEN ? ErrorCodes.CATALOG_OWNER_REQUIRED : ErrorCodes.OPERATOR_NOT_FOUND, status);
    }
}
