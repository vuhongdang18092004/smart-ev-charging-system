package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.dto.response.VehicleConnectorTypeResponse;
import com.smart.evcharging.backend.dto.response.VehicleInfoResponse;
import com.smart.evcharging.backend.dto.response.VehicleOptionResponse;
import com.smart.evcharging.backend.entity.ConnectorType;
import com.smart.evcharging.backend.entity.VehicleInfo;
import java.util.Comparator;
import java.util.List;

final class VehicleInfoResponses {
    private VehicleInfoResponses() {}

    static VehicleInfoResponse detail(VehicleInfo v) {
        return new VehicleInfoResponse(v.getId(), v.getBrand().getId(), v.getModel(), v.getBatteryKwh(),
                v.getRangeNedcKm(), v.getCreatedAt(), v.getUpdatedAt(), v.getCreatedByUserId(),
                v.getConsumptionKwhPerKm(), v.getAcMaxPowerKw(), v.getDcMaxPowerKw(), connectors(v));
    }

    static VehicleOptionResponse option(VehicleInfo v) {
        return new VehicleOptionResponse(v.getId(), v.getBrand().getId(), v.getModel(), v.getBrand().getName(),
                v.getBatteryKwh(), v.getConsumptionKwhPerKm(), v.getAcMaxPowerKw(), v.getDcMaxPowerKw(), connectors(v), v.getRangeNedcKm());
    }

    private static List<VehicleConnectorTypeResponse> connectors(VehicleInfo v) {
        return v.getConnectorTypes().stream().sorted(Comparator.comparing(ConnectorType::getCode))
                .map(c -> new VehicleConnectorTypeResponse(c.getId(), c.getCode(), c.getName(), c.getCurrentType(), c.getActive()))
                .toList();
    }
}
