package com.smart.evcharging.backend.repository;

import static com.smart.evcharging.backend.repository.DriverMembershipRepository.timestamp;

import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.AttentionStation;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.ConnectorTypeCount;
import com.smart.evcharging.backend.dto.response.OperatorDashboardResponse.RecentBlogSubmission;
import com.smart.evcharging.backend.entity.BlogPostStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class DashboardRepository {
    private final JdbcClient jdbc;

    public Map<String, Long> countUsersByRole() {
        return groupCounts("""
                SELECT role AS key_name, COUNT(*) AS cnt
                FROM users
                WHERE deleted_at IS NULL
                GROUP BY role
                """);
    }

    public Map<String, Long> countOperatorsByStatus() {
        return groupCounts("""
                SELECT COALESCE(status, 'active') AS key_name, COUNT(*) AS cnt
                FROM users
                WHERE role = 'operator' AND deleted_at IS NULL
                GROUP BY COALESCE(status, 'active')
                """);
    }

    public Map<String, Long> countStationsByStatus() {
        return groupCounts("""
                SELECT COALESCE(status, 'open') AS key_name, COUNT(*) AS cnt
                FROM stations
                WHERE deleted_at IS NULL
                GROUP BY COALESCE(status, 'open')
                """);
    }

    public Map<String, Long> countStationsByStatusForOperator(UUID operatorId) {
        return groupCounts("""
                SELECT COALESCE(status, 'open') AS key_name, COUNT(*) AS cnt
                FROM stations
                WHERE operator_id = :operatorId AND deleted_at IS NULL
                GROUP BY COALESCE(status, 'open')
                """, operatorId);
    }

    public Map<String, Long> countConnectorsByStatus() {
        return groupCounts("""
                SELECT c.status AS key_name, COUNT(c.id) AS cnt
                FROM connectors c
                JOIN stations s ON s.id = c.station_id
                WHERE s.deleted_at IS NULL
                GROUP BY c.status
                """);
    }

    public Map<String, Long> countConnectorsByStatusForOperator(UUID operatorId) {
        return groupCounts("""
                SELECT c.status AS key_name, COUNT(c.id) AS cnt
                FROM connectors c
                JOIN stations s ON s.id = c.station_id
                WHERE s.operator_id = :operatorId AND s.deleted_at IS NULL
                GROUP BY c.status
                """, operatorId);
    }

    public List<ConnectorTypeCount> countConnectorsByTypeForOperator(UUID operatorId) {
        return jdbc.sql("""
                SELECT ct.code, ct.name, ct.current_type, COUNT(c.id) AS cnt
                FROM connectors c
                JOIN stations s ON s.id = c.station_id
                JOIN connector_types ct ON ct.id = c.connector_type_id
                WHERE s.operator_id = :operatorId AND s.deleted_at IS NULL
                GROUP BY ct.id, ct.code, ct.name, ct.current_type
                ORDER BY cnt DESC, ct.code ASC
                """)
                .param("operatorId", operatorId)
                .query((rs, row) -> new ConnectorTypeCount(
                        rs.getString("code"),
                        rs.getString("name"),
                        rs.getString("current_type"),
                        rs.getLong("cnt")))
                .list();
    }

    public Map<String, Long> dailyNewStations(Instant startInclusive) {
        var rows = jdbc.sql("""
                SELECT to_char((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day,
                       COUNT(*) AS cnt
                FROM stations
                WHERE deleted_at IS NULL AND created_at >= :startInstant
                GROUP BY 1
                ORDER BY 1
                """)
                .param("startInstant", timestamp(startInclusive))
                .query((rs, row) -> Map.entry(rs.getString("day"), rs.getLong("cnt")))
                .list();
        return toMap(rows);
    }

    public Map<String, Long> dailyNewUsers(Instant startInclusive) {
        var rows = jdbc.sql("""
                SELECT to_char((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day,
                       COUNT(*) AS cnt
                FROM users
                WHERE deleted_at IS NULL AND created_at >= :startInstant
                GROUP BY 1
                ORDER BY 1
                """)
                .param("startInstant", timestamp(startInclusive))
                .query((rs, row) -> Map.entry(rs.getString("day"), rs.getLong("cnt")))
                .list();
        return toMap(rows);
    }

    public PaymentStats paymentStats() {
        return jdbc.sql("""
                SELECT
                    COUNT(*) FILTER (WHERE status = 'PAID' AND fulfilled_at IS NOT NULL) AS paid_count,
                    COALESCE(SUM(amount_vnd) FILTER (WHERE status = 'PAID' AND fulfilled_at IS NOT NULL), 0) AS revenue_vnd,
                    COUNT(*) FILTER (WHERE status IN ('CREATING', 'PENDING')) AS pending_count,
                    COUNT(*) FILTER (WHERE status = 'FAILED') AS failed_count,
                    COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled_count,
                    COUNT(*) FILTER (WHERE status = 'EXPIRED') AS expired_count,
                    COUNT(*) FILTER (WHERE status = 'REVIEW_REQUIRED') AS review_required_count
                FROM payment_orders
                """)
                .query((rs, row) -> new PaymentStats(
                        rs.getLong("paid_count"),
                        rs.getLong("revenue_vnd"),
                        rs.getLong("pending_count"),
                        rs.getLong("failed_count"),
                        rs.getLong("cancelled_count"),
                        rs.getLong("expired_count"),
                        rs.getLong("review_required_count")))
                .single();
    }

    public VipStats vipMembershipStats() {
        return jdbc.sql("""
                SELECT
                    COUNT(*) FILTER (WHERE m.vip_expires_at IS NOT NULL AND m.vip_expires_at > now()) AS active_vip,
                    COUNT(*) FILTER (
                        WHERE m.vip_expires_at IS NOT NULL
                          AND m.vip_expires_at > now()
                          AND m.vip_expires_at <= now() + interval '7 days'
                    ) AS expiring_soon_vip
                FROM driver_memberships m
                JOIN users u ON u.id = m.user_id
                WHERE u.deleted_at IS NULL AND u.role = 'driver'
                """)
                .query((rs, row) -> new VipStats(
                        rs.getLong("active_vip"),
                        rs.getLong("expiring_soon_vip")))
                .single();
    }

    public long currentVipPriceVnd() {
        return jdbc.sql("SELECT vip_price_vnd FROM membership_config WHERE id = 1")
                .query(Long.class)
                .single();
    }

    public ReviewStats reviewStats() {
        return jdbc.sql("""
                SELECT COUNT(r.id) AS total_reviews,
                       COALESCE(ROUND(AVG(r.rating)::numeric, 2), 0) AS avg_rating
                FROM reviews r
                JOIN stations s ON s.id = r.station_id
                WHERE s.deleted_at IS NULL
                """)
                .query((rs, row) -> new ReviewStats(
                        rs.getLong("total_reviews"),
                        rs.getBigDecimal("avg_rating")))
                .single();
    }

    public ReviewStats reviewStatsForOperator(UUID operatorId) {
        return jdbc.sql("""
                SELECT COUNT(r.id) AS total_reviews,
                       COALESCE(ROUND(AVG(r.rating)::numeric, 2), 0) AS avg_rating
                FROM reviews r
                JOIN stations s ON s.id = r.station_id
                WHERE s.operator_id = :operatorId AND s.deleted_at IS NULL
                """)
                .param("operatorId", operatorId)
                .query((rs, row) -> new ReviewStats(
                        rs.getLong("total_reviews"),
                        rs.getBigDecimal("avg_rating")))
                .single();
    }

    public Map<String, Long> countReportsByStatus() {
        return groupCounts("""
                SELECT COALESCE(sr.status, 'pending') AS key_name, COUNT(sr.id) AS cnt
                FROM station_reports sr
                JOIN stations s ON s.id = sr.station_id
                WHERE s.deleted_at IS NULL
                GROUP BY COALESCE(sr.status, 'pending')
                """);
    }

    public Map<String, Long> countReportsByStatusForOperator(UUID operatorId) {
        return groupCounts("""
                SELECT COALESCE(sr.status, 'pending') AS key_name, COUNT(sr.id) AS cnt
                FROM station_reports sr
                JOIN stations s ON s.id = sr.station_id
                WHERE s.operator_id = :operatorId AND s.deleted_at IS NULL
                GROUP BY COALESCE(sr.status, 'pending')
                """, operatorId);
    }

    public List<AttentionStation> attentionStationsForOperator(UUID operatorId) {
        return jdbc.sql("""
                SELECT s.id AS station_id,
                       s.name AS station_name,
                       COALESCE(s.status, 'open') AS station_status,
                       COUNT(sr.id) AS total_reports,
                       COUNT(sr.id) FILTER (WHERE COALESCE(sr.status, 'pending') = 'pending') AS pending_reports
                FROM stations s
                JOIN station_reports sr ON sr.station_id = s.id
                WHERE s.operator_id = :operatorId AND s.deleted_at IS NULL
                GROUP BY s.id, s.name, s.status
                ORDER BY pending_reports DESC, total_reports DESC, s.name ASC
                LIMIT 5
                """)
                .param("operatorId", operatorId)
                .query((rs, row) -> new AttentionStation(
                        rs.getObject("station_id", UUID.class),
                        rs.getString("station_name"),
                        rs.getString("station_status"),
                        rs.getLong("total_reports"),
                        rs.getLong("pending_reports")))
                .list();
    }

    public Map<String, Long> countBlogsByStatus() {
        return groupCounts("""
                SELECT status AS key_name, COUNT(*) AS cnt
                FROM blog_posts
                WHERE deleted_at IS NULL
                GROUP BY status
                """);
    }

    public long countApprovedPublishedBlogs() {
        return jdbc.sql("""
                SELECT COUNT(*)
                FROM blog_posts
                WHERE deleted_at IS NULL AND status = 'PUBLISHED' AND reviewed_by IS NOT NULL
                """)
                .query(Long.class)
                .single();
    }

    public Map<String, Long> countBlogsByStatusForAuthor(UUID authorId) {
        return groupCounts("""
                SELECT status AS key_name, COUNT(*) AS cnt
                FROM blog_posts
                WHERE author_id = :operatorId AND deleted_at IS NULL
                GROUP BY status
                """, authorId);
    }

    public List<RecentBlogSubmission> recentBlogSubmissionsForAuthor(UUID authorId) {
        return jdbc.sql("""
                SELECT id, title, status, created_at, updated_at, reviewed_at, published_at, rejection_reason
                FROM blog_posts
                WHERE author_id = :operatorId AND deleted_at IS NULL
                ORDER BY COALESCE(reviewed_at, updated_at, created_at) DESC, id DESC
                LIMIT 5
                """)
                .param("operatorId", authorId)
                .query((rs, row) -> new RecentBlogSubmission(
                        rs.getObject("id", UUID.class),
                        rs.getString("title"),
                        BlogPostStatus.valueOf(rs.getString("status")),
                        instant(rs, "created_at"),
                        instant(rs, "updated_at"),
                        instant(rs, "reviewed_at"),
                        instant(rs, "published_at"),
                        rs.getString("rejection_reason")))
                .list();
    }

    private Map<String, Long> groupCounts(String sql) {
        var rows = jdbc.sql(sql)
                .query((rs, row) -> Map.entry(rs.getString("key_name"), rs.getLong("cnt")))
                .list();
        return toMap(rows);
    }

    private Map<String, Long> groupCounts(String sql, UUID operatorId) {
        var rows = jdbc.sql(sql)
                .param("operatorId", operatorId)
                .query((rs, row) -> Map.entry(rs.getString("key_name"), rs.getLong("cnt")))
                .list();
        return toMap(rows);
    }

    private static Map<String, Long> toMap(List<Map.Entry<String, Long>> entries) {
        Map<String, Long> result = new LinkedHashMap<>();
        for (var entry : entries) {
            result.put(entry.getKey(), entry.getValue());
        }
        return result;
    }

    private static Instant instant(java.sql.ResultSet rs, String column) throws java.sql.SQLException {
        var value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    public record PaymentStats(
            long paidCount,
            long revenueVnd,
            long pendingCount,
            long failedCount,
            long cancelledCount,
            long expiredCount,
            long reviewRequiredCount) {}

    public record VipStats(long activeVip, long expiringSoonVip) {}

    public record ReviewStats(long totalReviews, BigDecimal averageRating) {}
}
