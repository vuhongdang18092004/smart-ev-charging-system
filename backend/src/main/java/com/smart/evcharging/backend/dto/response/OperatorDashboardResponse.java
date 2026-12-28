package com.smart.evcharging.backend.dto.response;

import com.smart.evcharging.backend.entity.BlogPostStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record OperatorDashboardResponse(
        StationOverview stations,
        ServiceQuality quality,
        ContentSummary content) {

    public record StationOverview(
            long totalStations,
            Map<String, Long> stationsByStatus,
            long totalConnectors,
            Map<String, Long> connectorsByStatus,
            List<ConnectorTypeCount> connectorsByType) {}

    public record ConnectorTypeCount(
            String code,
            String name,
            String currentType,
            long count) {}

    public record ServiceQuality(
            long totalReviews,
            BigDecimal averageRating,
            long totalReports,
            Map<String, Long> reportsByStatus,
            List<AttentionStation> attentionStations) {}

    public record AttentionStation(
            UUID stationId,
            String stationName,
            String stationStatus,
            long totalReports,
            long pendingReports) {}

    public record ContentSummary(
            long totalBlogs,
            long pendingBlogs,
            long approvedBlogs,
            long rejectedBlogs,
            long draftBlogs,
            long archivedBlogs,
            List<RecentBlogSubmission> recentSubmissions) {}

    public record RecentBlogSubmission(
            UUID id,
            String title,
            BlogPostStatus status,
            Instant createdAt,
            Instant updatedAt,
            Instant reviewedAt,
            Instant publishedAt,
            String rejectionReason) {}
}
