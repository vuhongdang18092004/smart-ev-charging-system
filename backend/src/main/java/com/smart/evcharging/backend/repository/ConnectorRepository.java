package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.entity.Connector;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.*;

public interface ConnectorRepository extends JpaRepository<Connector, UUID> {
    interface StationConnectorCode {
        UUID getStationId();
        String getCode();
    }

    @Query("""
            select distinct c.station.id as stationId, c.connectorType.code as code
            from Connector c where c.station.id in :stationIds and c.connectorType.active = true
            order by c.connectorType.code
            """)
    List<StationConnectorCode> findActiveCodes(List<UUID> stationIds);

    interface StationPower {
        UUID getStationId();
        BigDecimal getMaxPowerKw();
    }

    @Query("""
            select c.station.id as stationId, max(c.powerKw) as maxPowerKw
            from Connector c where c.station.id in :stationIds
                and c.connectorType.active = true and c.powerKw > 0
            group by c.station.id
            """)
    List<StationPower> findMaximumPowers(List<UUID> stationIds);

    @EntityGraph(attributePaths = "connectorType")
    List<Connector> findByStationIdOrderById(UUID stationId);

    @Query("select c.station.id from Connector c where c.id = :id")
    Optional<UUID> findStationId(UUID id);

    @Query("select c.code from Connector c where c.station.id = :stationId and c.code is not null")
    List<String> findCodesByStationId(UUID stationId);

    boolean existsByStationIdAndCodeAndIdNot(UUID stationId, String code, UUID id);
}
