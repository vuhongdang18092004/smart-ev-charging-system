package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse;
import com.smart.evcharging.backend.dto.response.ApiResponse;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse;
import com.smart.evcharging.backend.service.DashboardService;
import java.security.Principal;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard")
@RequiredArgsConstructor
public class DashboardController extends BaseController {
    private final DashboardService dashboard;

    @GetMapping("/admin")
    public ResponseEntity<ApiResponse<AdminDashboardResponse>> admin(
            Principal principal,
            @RequestParam(defaultValue = "30d") String range) {
        return ok(dashboard.adminDashboard(principal.getName(), range));
    }

    @GetMapping("/operator")
    public ResponseEntity<ApiResponse<OperatorDashboardResponse>> operator(Principal principal) {
        return ok(dashboard.operatorDashboard(principal.getName()));
    }
}
