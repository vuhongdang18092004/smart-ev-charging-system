package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.MembershipResponse;
import com.smart.evcharging.backend.service.MembershipService;
import com.smart.evcharging.backend.service.PaymentService;
import java.security.Principal;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/membership")
@RequiredArgsConstructor
public class MembershipController extends BaseController {
    private final MembershipService memberships;
    private final PaymentService payments;

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<MembershipResponse>> me(Principal driver) {
        return ok(memberships.current(driver.getName()));
    }

    @GetMapping("/plan")
    public ResponseEntity<ApiResponse<Plan>> plan() {
        return ok(new Plan("VIP", payments.price(), MembershipService.QUOTA, MembershipService.DAYS));
    }

    public record Plan(String planCode, long priceVnd, int bonusQuota, int durationDays) {}
}
