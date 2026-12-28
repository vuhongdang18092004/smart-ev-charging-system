package com.smart.evcharging.backend.dto.response;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public record AdminDashboardResponse(
        Overview overview,
        Growth growth,
        VipPayment vipPayment,
        Quality quality) {

    public record Overview(
            long totalUsers,
            Map<String, Long> usersByRole,
            long totalOperators,
            Map<String, Long> operatorsByStatus,
            long totalStations,
            Map<String, Long> stationsByStatus,
            long totalConnectors,
            Map<String, Long> connectorsByStatus) {}

    public record Growth(
            String range,
            int rangeDays,
            long newStations,
            long newUsers,
            List<DailyPoint> series) {}

    public record DailyPoint(
            String date,
            long newStations,
            long newUsers) {}

    public record VipPayment(
            long paidTransactions,
            long totalRevenueVnd,
            long pendingTransactions,
            long failedTransactions,
            long cancelledTransactions,
            long expiredTransactions,
            long reviewRequiredTransactions,
            long activeVipMemberships,
            long expiringSoonVipMemberships,
            long currentVipPriceVnd) {}

    public record Quality(
            long totalReviews,
            BigDecimal averageRating,
            long totalReports,
            Map<String, Long> reportsByStatus,
            long totalBlogs,
            long pendingBlogs,
            long approvedPublishedBlogs,
            long publishedBlogs,
            long rejectedBlogs,
            long draftBlogs,
            long archivedBlogs) {}
}
