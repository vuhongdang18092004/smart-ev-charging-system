package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.constants.DomainValues;
import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse.DailyPoint;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse.Growth;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse.Overview;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse.Quality;
import com.smart.evcharging.backend.dto.response.AdminDashboardResponse.VipPayment;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.ContentSummary;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.ServiceQuality;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.StationOverview;
import com.smart.evcharging.backend.entity.BlogPostStatus;
import com.smart.evcharging.backend.entity.UserAccount;
import com.smart.evcharging.backend.repository.DashboardRepository;
import com.smart.evcharging.backend.repository.UserAccountRepository;
import com.smart.evcharging.backend.service.DashboardService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class DashboardServiceImpl implements DashboardService {
    private static final ZoneId DASHBOARD_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final List<String> USER_ROLES = List.of(DomainValues.DRIVER, DomainValues.OPERATOR, DomainValues.ADMIN);
    private static final List<String> USER_STATUS_KEYS = List.of("active", "pending", "banned");
    private static final List<String> STATION_STATUS_KEYS = List.of("open", "closed", "temporarily_closed", "maintenance");
    private static final List<String> CONNECTOR_STATUS_KEYS = List.of("available", "occupied", "maintenance", "out_of_service");
    private static final List<String> REPORT_STATUS_KEYS = List.of("pending", "verified", "rejected");

    private final DashboardRepository dashboard;
    private final UserAccountRepository users;

    @Override
    public AdminDashboardResponse adminDashboard(String email, String range) {
        requireActor(email, DomainValues.ADMIN);
        int rangeDays = parseRangeDays(range);
        String normalizedRange = rangeDays + "d";

        Map<String, Long> usersByRole = withDefaults(dashboard.countUsersByRole(), USER_ROLES);
        Map<String, Long> operatorsByStatus = withDefaults(dashboard.countOperatorsByStatus(), USER_STATUS_KEYS);
        Map<String, Long> stationsByStatus = withDefaults(dashboard.countStationsByStatus(), STATION_STATUS_KEYS);
        Map<String, Long> connectorsByStatus = withDefaults(dashboard.countConnectorsByStatus(), CONNECTOR_STATUS_KEYS);

        Overview overview = new Overview(
                sum(usersByRole),
                usersByRole,
                sum(operatorsByStatus),
                operatorsByStatus,
                sum(stationsByStatus),
                stationsByStatus,
                sum(connectorsByStatus),
                connectorsByStatus);

        Growth growth = buildGrowth(normalizedRange, rangeDays);

        var payment = dashboard.paymentStats();
        var vip = dashboard.vipMembershipStats();
        VipPayment vipPayment = new VipPayment(
                payment.paidCount(),
                payment.revenueVnd(),
                payment.pendingCount(),
                payment.failedCount(),
                payment.cancelledCount(),
                payment.expiredCount(),
                payment.reviewRequiredCount(),
                vip.activeVip(),
                vip.expiringSoonVip(),
                dashboard.currentVipPriceVnd());

        var reviews = dashboard.reviewStats();
        Map<String, Long> reportsByStatus = withDefaults(dashboard.countReportsByStatus(), REPORT_STATUS_KEYS);
        Map<String, Long> blogsByStatus = dashboard.countBlogsByStatus();

        Quality quality = new Quality(
                reviews.totalReviews(),
                reviews.averageRating(),
                sum(reportsByStatus),
                reportsByStatus,
                sum(blogsByStatus),
                blogsByStatus.getOrDefault(BlogPostStatus.PENDING_REVIEW.name(), 0L),
                dashboard.countApprovedPublishedBlogs(),
                blogsByStatus.getOrDefault(BlogPostStatus.PUBLISHED.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.REJECTED.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.DRAFT.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.ARCHIVED.name(), 0L));

        return new AdminDashboardResponse(overview, growth, vipPayment, quality);
    }

    @Override
    public OperatorDashboardResponse operatorDashboard(String email) {
        UserAccount operator = requireActor(email, DomainValues.OPERATOR);

        Map<String, Long> stationsByStatus = withDefaults(
                dashboard.countStationsByStatusForOperator(operator.getId()), STATION_STATUS_KEYS);
        Map<String, Long> connectorsByStatus = withDefaults(
                dashboard.countConnectorsByStatusForOperator(operator.getId()), CONNECTOR_STATUS_KEYS);
        var connectorsByType = dashboard.countConnectorsByTypeForOperator(operator.getId());

        StationOverview stations = new StationOverview(
                sum(stationsByStatus),
                stationsByStatus,
                sum(connectorsByStatus),
                connectorsByStatus,
                connectorsByType);

        var reviews = dashboard.reviewStatsForOperator(operator.getId());
        Map<String, Long> reportsByStatus = withDefaults(
                dashboard.countReportsByStatusForOperator(operator.getId()), REPORT_STATUS_KEYS);
        var attentionStations = dashboard.attentionStationsForOperator(operator.getId());

        ServiceQuality quality = new ServiceQuality(
                reviews.totalReviews(),
                reviews.averageRating(),
                sum(reportsByStatus),
                reportsByStatus,
                attentionStations);

        Map<String, Long> blogsByStatus = dashboard.countBlogsByStatusForAuthor(operator.getId());
        ContentSummary content = new ContentSummary(
                sum(blogsByStatus),
                blogsByStatus.getOrDefault(BlogPostStatus.PENDING_REVIEW.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.PUBLISHED.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.REJECTED.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.DRAFT.name(), 0L),
                blogsByStatus.getOrDefault(BlogPostStatus.ARCHIVED.name(), 0L),
                dashboard.recentBlogSubmissionsForAuthor(operator.getId()));

        return new OperatorDashboardResponse(stations, quality, content);
    }

    private Growth buildGrowth(String rangeLabel, int rangeDays) {
        LocalDate today = LocalDate.now(DASHBOARD_ZONE);
        LocalDate startDate = today.minusDays(rangeDays - 1L);
        Instant startInstant = startDate.atStartOfDay(DASHBOARD_ZONE).toInstant();

        Map<String, Long> stationDaily = dashboard.dailyNewStations(startInstant);
        Map<String, Long> userDaily = dashboard.dailyNewUsers(startInstant);

        List<DailyPoint> series = new ArrayList<>(rangeDays);
        long newStationsTotal = 0L;
        long newUsersTotal = 0L;
        for (int i = 0; i < rangeDays; i++) {
            String day = startDate.plusDays(i).toString();
            long sCount = stationDaily.getOrDefault(day, 0L);
            long uCount = userDaily.getOrDefault(day, 0L);
            newStationsTotal += sCount;
            newUsersTotal += uCount;
            series.add(new DailyPoint(day, sCount, uCount));
        }

        return new Growth(rangeLabel, rangeDays, newStationsTotal, newUsersTotal, series);
    }

    private UserAccount requireActor(String email, String requiredRole) {
        if (email == null || email.isBlank()) {
            throw new CustomBusinessException(ErrorCodes.FORBIDDEN, HttpStatus.FORBIDDEN);
        }
        return users.findByLoginEmail(email)
                .filter(user -> requiredRole.equals(user.getRole()))
                .orElseThrow(() -> new CustomBusinessException(ErrorCodes.FORBIDDEN, HttpStatus.FORBIDDEN));
    }

    private static int parseRangeDays(String range) {
        if (range == null || range.isBlank()) return 30;
        return switch (range.strip()) {
            case "7d" -> 7;
            case "30d" -> 30;
            case "90d" -> 90;
            default -> throw new CustomBusinessException(ErrorCodes.INVALID_REQUEST, HttpStatus.BAD_REQUEST);
        };
    }

    private static Map<String, Long> withDefaults(Map<String, Long> actual, List<String> expectedKeys) {
        Map<String, Long> merged = new LinkedHashMap<>();
        for (String key : expectedKeys) {
            merged.put(key, actual.getOrDefault(key, 0L));
        }
        for (var entry : actual.entrySet()) {
            merged.putIfAbsent(entry.getKey(), entry.getValue());
        }
        return merged;
    }

    private static long sum(Map<String, Long> values) {
        return values.values().stream().mapToLong(Long::longValue).sum();
    }
}
