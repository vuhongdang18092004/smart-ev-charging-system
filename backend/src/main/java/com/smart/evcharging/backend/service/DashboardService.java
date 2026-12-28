package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.dto.response.AdminDashboardResponse;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse;

public interface DashboardService {
    AdminDashboardResponse adminDashboard(String email, String range);

    OperatorDashboardResponse operatorDashboard(String email);
}
