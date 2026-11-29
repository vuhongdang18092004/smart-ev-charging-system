package com.smart.evcharging.backend.repository;

import com.smart.evcharging.backend.entity.VehicleInfo;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import java.util.UUID;
import org.springframework.data.jpa.repository.*;

public interface VehicleInfoRepository extends JpaRepository<VehicleInfo, UUID>, JpaSpecificationExecutor<VehicleInfo> {
    @Override
    @EntityGraph(attributePaths = "brand")
    Page<VehicleInfo> findAll(Specification<VehicleInfo> spec, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<VehicleInfo> findByIdAndDeletedAtIsNull(UUID id);
}
