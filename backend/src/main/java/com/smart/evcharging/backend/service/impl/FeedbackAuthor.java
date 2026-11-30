package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.DomainValues;
import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.entity.UserAccount;
import com.smart.evcharging.backend.repository.UserAccountRepository;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
class FeedbackAuthor {
    private final UserAccountRepository users;

    UserAccount resolve(Authentication actor, UUID requestedId) {
        if (actor.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_DRIVER"))) {
            UserAccount driver = users.findByLoginEmail(actor.getName())
                    .filter(user -> DomainValues.DRIVER.equals(user.getRole()))
                    .orElseThrow(FeedbackAuthor::forbidden);
            if (requestedId != null && !requestedId.equals(driver.getId())) throw forbidden();
            return driver;
        }
        if (requestedId == null) throw invalidDriver();
        return users.findByIdAndRoleAndDeletedAtIsNull(requestedId, DomainValues.DRIVER)
                .orElseThrow(FeedbackAuthor::invalidDriver);
    }

    private static CustomBusinessException forbidden() {
        return new CustomBusinessException(ErrorCodes.FEEDBACK_FORBIDDEN, HttpStatus.FORBIDDEN);
    }

    private static CustomBusinessException invalidDriver() {
        return new CustomBusinessException(ErrorCodes.INVALID_DRIVER, HttpStatus.BAD_REQUEST);
    }
}
