package com.smart.evcharging.backend.service.impl;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.common.constants.DomainValues;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.AttentionStation;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.ConnectorTypeCount;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.RecentBlogSubmission;
import com.smart.evcharging.backend.entity.BlogPostStatus;
import com.smart.evcharging.backend.entity.UserAccount;
import com.smart.evcharging.backend.repository.DashboardRepository;
import com.smart.evcharging.backend.repository.DashboardRepository.PaymentStats;
import com.smart.evcharging.backend.repository.DashboardRepository.ReviewStats;
import com.smart.evcharging.backend.repository.DashboardRepository.VipStats;
import com.smart.evcharging.backend.repository.UserAccountRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class DashboardServiceImplTest {
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Mock
    DashboardRepository dashboard;

    @Mock
    UserAccountRepository users;

    @InjectMocks
    DashboardServiceImpl service;

    @Test
    void adminDashboardAggregatesAllGroupsAndZeroFillsGrowth() {
        UserAccount admin = account(UUID.randomUUID(), "admin@chargeops.vn", DomainValues.ADMIN);
        when(users.findByLoginEmail("admin@chargeops.vn")).thenReturn(Optional.of(admin));

        when(dashboard.countUsersByRole()).thenReturn(Map.of("driver", 120L, "operator", 8L, "admin", 2L));
        when(dashboard.countOperatorsByStatus()).thenReturn(Map.of("active", 7L, "pending", 1L));
        when(dashboard.countStationsByStatus()).thenReturn(Map.of("open", 30L, "maintenance", 4L));
        when(dashboard.countConnectorsByStatus()).thenReturn(Map.of("available", 80L, "occupied", 15L));

        String today = LocalDate.now(ZONE).toString();
        String yesterday = LocalDate.now(ZONE).minusDays(1).toString();
        when(dashboard.dailyNewStations(any())).thenReturn(Map.of(today, 3L, yesterday, 2L));
        when(dashboard.dailyNewUsers(any())).thenReturn(Map.of(today, 5L));

        when(dashboard.paymentStats()).thenReturn(new PaymentStats(14L, 140000L, 3L, 2L, 1L, 4L, 1L));
        when(dashboard.vipMembershipStats()).thenReturn(new VipStats(12L, 2L));
        when(dashboard.currentVipPriceVnd()).thenReturn(10000L);

        when(dashboard.reviewStats()).thenReturn(new ReviewStats(45L, new BigDecimal("4.35")));
        when(dashboard.countReportsByStatus()).thenReturn(Map.of("pending", 5L, "verified", 9L, "rejected", 2L));
        when(dashboard.countBlogsByStatus()).thenReturn(Map.of(
                "PENDING_REVIEW", 3L,
                "PUBLISHED", 10L,
                "REJECTED", 1L,
                "DRAFT", 2L));
        when(dashboard.countApprovedPublishedBlogs()).thenReturn(6L);

        var result = service.adminDashboard("admin@chargeops.vn", "7d");

        assertEquals(130L, result.overview().totalUsers());
        assertEquals(8L, result.overview().totalOperators());
        assertEquals(34L, result.overview().totalStations());
        assertEquals(95L, result.overview().totalConnectors());

        assertEquals("7d", result.growth().range());
        assertEquals(7, result.growth().series().size());
        assertEquals(5L, result.growth().newStations());
        assertEquals(5L, result.growth().newUsers());

        assertEquals(14L, result.vipPayment().paidTransactions());
        assertEquals(140000L, result.vipPayment().totalRevenueVnd());
        assertEquals(3L, result.vipPayment().pendingTransactions());
        assertEquals(2L, result.vipPayment().failedTransactions());
        assertEquals(12L, result.vipPayment().activeVipMemberships());
        assertEquals(2L, result.vipPayment().expiringSoonVipMemberships());

        assertEquals(45L, result.quality().totalReviews());
        assertEquals(new BigDecimal("4.35"), result.quality().averageRating());
        assertEquals(16L, result.quality().totalReports());
        assertEquals(3L, result.quality().pendingBlogs());
        assertEquals(6L, result.quality().approvedPublishedBlogs());
        assertEquals(10L, result.quality().publishedBlogs());
        assertEquals(1L, result.quality().rejectedBlogs());
    }

    @Test
    void adminDashboardRejectsOperatorAndInvalidRange() {
        UserAccount operator = account(UUID.randomUUID(), "op@chargeops.vn", DomainValues.OPERATOR);
        when(users.findByLoginEmail("op@chargeops.vn")).thenReturn(Optional.of(operator));

        CustomBusinessException forbidden = assertThrows(CustomBusinessException.class,
                () -> service.adminDashboard("op@chargeops.vn", "30d"));
        assertEquals(HttpStatus.FORBIDDEN, forbidden.getStatus());

        UserAccount admin = account(UUID.randomUUID(), "admin@chargeops.vn", DomainValues.ADMIN);
        when(users.findByLoginEmail("admin@chargeops.vn")).thenReturn(Optional.of(admin));
        CustomBusinessException badRange = assertThrows(CustomBusinessException.class,
                () -> service.adminDashboard("admin@chargeops.vn", "365d"));
        assertEquals(HttpStatus.BAD_REQUEST, badRange.getStatus());
    }

    @Test
    void operatorDashboardScopesAllQueriesToAuthenticatedOperator() {
        UUID operatorId = UUID.randomUUID();
        UserAccount operator = account(operatorId, "op@chargeops.vn", DomainValues.OPERATOR);
        when(users.findByLoginEmail("op@chargeops.vn")).thenReturn(Optional.of(operator));

        when(dashboard.countStationsByStatusForOperator(operatorId)).thenReturn(Map.of("open", 4L, "closed", 1L));
        when(dashboard.countConnectorsByStatusForOperator(operatorId)).thenReturn(Map.of("available", 10L, "occupied", 2L));
        when(dashboard.countConnectorsByTypeForOperator(operatorId))
                .thenReturn(List.of(new ConnectorTypeCount("CCS2", "CCS Combo 2", "DC", 8L)));
        when(dashboard.reviewStatsForOperator(operatorId)).thenReturn(new ReviewStats(18L, new BigDecimal("4.60")));
        when(dashboard.countReportsByStatusForOperator(operatorId)).thenReturn(Map.of("pending", 3L, "verified", 1L));
        UUID stationId = UUID.randomUUID();
        when(dashboard.attentionStationsForOperator(operatorId))
                .thenReturn(List.of(new AttentionStation(stationId, "Trạm Cầu Giấy", "open", 4L, 3L)));
        when(dashboard.countBlogsByStatusForAuthor(operatorId))
                .thenReturn(Map.of("PENDING_REVIEW", 2L, "PUBLISHED", 3L, "REJECTED", 1L));
        when(dashboard.recentBlogSubmissionsForAuthor(operatorId)).thenReturn(List.of(
                new RecentBlogSubmission(UUID.randomUUID(), "Hướng dẫn sạc nhanh", BlogPostStatus.PUBLISHED,
                        Instant.now(), Instant.now(), Instant.now(), Instant.now(), null)));

        var result = service.operatorDashboard("op@chargeops.vn");

        assertEquals(5L, result.stations().totalStations());
        assertEquals(12L, result.stations().totalConnectors());
        assertEquals(1, result.stations().connectorsByType().size());
        assertEquals(18L, result.quality().totalReviews());
        assertEquals(new BigDecimal("4.60"), result.quality().averageRating());
        assertEquals(4L, result.quality().totalReports());
        assertEquals(1, result.quality().attentionStations().size());
        assertEquals(6L, result.content().totalBlogs());
        assertEquals(2L, result.content().pendingBlogs());
        assertEquals(3L, result.content().approvedBlogs());
        assertEquals(1L, result.content().rejectedBlogs());
        assertEquals(1, result.content().recentSubmissions().size());

        verify(dashboard).countStationsByStatusForOperator(operatorId);
        verify(dashboard).countConnectorsByStatusForOperator(operatorId);
        verify(dashboard).countConnectorsByTypeForOperator(operatorId);
        verify(dashboard).reviewStatsForOperator(operatorId);
        verify(dashboard).countReportsByStatusForOperator(operatorId);
        verify(dashboard).attentionStationsForOperator(operatorId);
        verify(dashboard).countBlogsByStatusForAuthor(operatorId);
        verify(dashboard).recentBlogSubmissionsForAuthor(operatorId);
    }

    @Test
    void operatorDashboardRejectsAdminAccount() {
        UserAccount admin = account(UUID.randomUUID(), "admin@chargeops.vn", DomainValues.ADMIN);
        when(users.findByLoginEmail("admin@chargeops.vn")).thenReturn(Optional.of(admin));

        CustomBusinessException forbidden = assertThrows(CustomBusinessException.class,
                () -> service.operatorDashboard("admin@chargeops.vn"));
        assertEquals(HttpStatus.FORBIDDEN, forbidden.getStatus());
    }

    private static UserAccount account(UUID id, String email, String role) {
        UserAccount account = new UserAccount();
        ReflectionTestUtils.setField(account, "id", id);
        account.setEmail(email);
        account.setRole(role);
        account.setStatus(DomainValues.ACTIVE);
        account.setEmailVerified(true);
        return account;
    }
}
