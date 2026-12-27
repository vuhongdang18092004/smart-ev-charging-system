package com.smart.evcharging.backend.service.suggestion;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public final class SuggestionData {
    private SuggestionData() {}

    public record Point(double latitude, double longitude) {
        public boolean valid() {
            return Double.isFinite(latitude) && Math.abs(latitude) <= 90
                    && Double.isFinite(longitude) && Math.abs(longitude) <= 180;
        }
    }
    public record Bounds(double minLat, double maxLat, double minLng, double maxLng) {}
    public record Trip(Point origin, Point destination, double initialSoc, Double targetSoc, Double searchRadiusKm,
            String weights, UUID modelId, UUID brandId, double battery, int nedcKm, Double consumption,
            Double acPower, Double dcPower, Double reserveSoc) {
        public Trip(Point origin, Point destination, double initialSoc, Double targetSoc, Double searchRadiusKm,
                String weights, UUID modelId, UUID brandId, double battery, int nedcKm, Double consumption,
                Double acPower, Double dcPower) {
            this(origin, destination, initialSoc, targetSoc, searchRadiusKm, weights, modelId, brandId, battery,
                    nedcKm, consumption, acPower, dcPower, null);
        }
    }
    public record Route(double distanceKm, double minutes, List<Point> points) {}
    public record Leg(double distanceKm, double minutes) {}
    public record DirectionalLegs(Leg inbound, Leg outbound) {}
    public record Matrix(List<DirectionalLegs> legs, int requestedElements) {}
    public record Port(UUID stationId, String stationName, String address, Point point,
            BigDecimal price, String stationStatus, UUID operatorId, String operatorName, UUID connectorId,
            String connectorStatus, Double power, UUID typeId, String code, String typeName, String currentType, String operatorLogoUrl) {
        public Port(UUID stationId, String stationName, String address, Point point, BigDecimal price,
                String stationStatus, UUID operatorId, String operatorName, UUID connectorId, String connectorStatus,
                Double power, UUID typeId, String code, String typeName, String currentType) {
            this(stationId, stationName, address, point, price, stationStatus, operatorId, operatorName,
                    connectorId, connectorStatus, power, typeId, code, typeName, currentType, null);
        }
    }
    public record Projection(Point point, double distanceToRouteKm, double distanceAlongRouteKm, int segmentIndex) {}
    public record Energy(double battery, double initialSoc, double targetSoc, double reserveSoc,
            double consumption, double initialRange, double postChargeRange) {
        public double socAfter(double soc, double distance) {
            return soc - distance * consumption / battery;
        }
    }
    public record Criteria(Double distance, Double time, Double cost) {}
}
