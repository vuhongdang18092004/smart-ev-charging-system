package com.smart.evcharging.backend.common.exception;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.dto.response.MembershipResponse;
import org.springframework.http.HttpStatus;

public class SuggestionQuotaException extends CustomBusinessException {
    private final MembershipResponse membership;

    public SuggestionQuotaException(MembershipResponse membership) {
        super(ErrorCodes.SUGGESTION_QUOTA_EXHAUSTED, HttpStatus.TOO_MANY_REQUESTS);
        this.membership = membership;
    }

    public MembershipResponse membership() {
        return membership;
    }
}
