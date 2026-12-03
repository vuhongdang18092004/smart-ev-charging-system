package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.request.MembershipConfigRequest;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.PaginatedResponse;
import com.smart.evcharging.backend.dto.response.PaymentResponse;
import com.smart.evcharging.backend.service.PaymentService;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class PaymentController extends BaseController {
    private final PaymentService payments;

    @PostMapping("/payments/vip")
    public ResponseEntity<ApiResponse<PaymentResponse>> create(Principal driver) {
        return ok(payments.create(driver.getName()));
    }

    @GetMapping("/payments/{id}")
    public ResponseEntity<ApiResponse<PaymentResponse>> get(Principal driver, @PathVariable UUID id) {
        return ok(payments.get(driver.getName(), id));
    }

    @PostMapping("/payments/{id}/reconcile")
    public ResponseEntity<ApiResponse<PaymentResponse>> reconcile(Principal driver, @PathVariable UUID id) {
        return ok(payments.reconcile(driver.getName(), id));
    }

    @PostMapping("/payments/{id}/cancel")
    public ResponseEntity<ApiResponse<PaymentResponse>> cancel(Principal driver, @PathVariable UUID id) {
        return ok(payments.cancel(driver.getName(), id));
    }

    @GetMapping("/payments/history")
    public ResponseEntity<ApiResponse<PaginatedResponse<PaymentResponse>>> history(Principal driver, Pageable page) {
        return ok(payments.history(driver.getName(), page));
    }

    @GetMapping("/admin/membership/config")
    public ResponseEntity<ApiResponse<Price>> price() {
        return ok(new Price(payments.price()));
    }

    @PatchMapping("/admin/membership/config")
    public ResponseEntity<ApiResponse<Price>> changePrice(@Valid @RequestBody MembershipConfigRequest request) {
        return ok(new Price(payments.changePrice(request.vipPriceVnd().longValueExact())));
    }

    @GetMapping("/admin/payments")
    public ResponseEntity<ApiResponse<PaginatedResponse<PaymentService.AdminPayment>>> payments(
            @RequestParam(required = false) PaymentResponse.Status status, Pageable page) {
        return ok(payments.list(status, page));
    }

    @PostMapping("/webhooks/payos")
    public ResponseEntity<ApiResponse<Void>> webhook(@RequestBody String payload) {
        payments.webhook(payload);
        return ok(null);
    }

    public record Price(long vipPriceVnd) {}
}
