package com.smart.evcharging.backend.entity;

import com.smart.evcharging.backend.common.base.BaseEntity;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "vehicles_infor")
public class VehicleInfo extends BaseEntity {
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "brand_id", nullable = false)
    private Brand brand;

    @Column(name = "created_by_user_id")
    private UUID createdByUserId;

    @Column(nullable = false, length = 100)
    private String model;

    @Column(name = "battery_kwh", nullable = false, precision = 8, scale = 2)
    private BigDecimal batteryKwh;

    @Column(name = "range_nedc_km", nullable = false)
    private int rangeNedcKm;

    @Column(name = "consumption_kwh_per_km", precision = 5, scale = 3)
    private BigDecimal consumptionKwhPerKm;

    @Column(name = "ac_max_power_kw", precision = 5, scale = 2)
    private BigDecimal acMaxPowerKw;

    @Column(name = "dc_max_power_kw", precision = 6, scale = 2)
    private BigDecimal dcMaxPowerKw;

    @BatchSize(size = 100)
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "vehicle_connector_types",
            joinColumns = @JoinColumn(name = "vehicle_id"),
            inverseJoinColumns = @JoinColumn(name = "connector_type_id"))
    private Set<ConnectorType> connectorTypes = new HashSet<>();
}
