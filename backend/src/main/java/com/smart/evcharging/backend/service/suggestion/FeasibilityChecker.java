package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;

import java.math.BigDecimal;
import java.util.Comparator;

public final class FeasibilityChecker {
    private FeasibilityChecker() {}

    public record Charging(Double vehiclePower, Double effectivePower, double energy, Double minutes, BigDecimal cost) {}
    // Repository already restricts ports to compatible, operational connectors.
    // Current occupancy is not a forecast of availability on arrival.
    public record PortCharge(Port port, Charging charge) {
        public static final Comparator<PortCharge> PLANNING_ORDER = Comparator
                .comparing((PortCharge option) -> option.charge().effectivePower(), Comparator.reverseOrder())
                .thenComparing(option -> option.port().connectorId());
    }

    public record Soc(double arrival, double departure, Double destination) {}

    public static Soc evaluate(Energy e, double inboundKm, Double outboundKm, double toleranceKm) {
        if (inboundKm > e.initialRange() + toleranceKm
                || outboundKm != null && outboundKm > e.postChargeRange() + toleranceKm) return null;
        double arrival = e.socAfter(e.initialSoc(), inboundKm);
        double departure = Math.max(arrival, e.targetSoc());
        Double destination = outboundKm == null ? null : e.socAfter(departure, outboundKm);
        return new Soc(arrival, departure, destination);
    }

    public static Charging charge(Trip trip, Energy energy, Port port, Soc soc) {
        Double limit = switch (port.currentType()) {
            case "AC" -> trip.acPower();
            case "DC" -> trip.dcPower();
            default -> null;
        };
        Double effective = limit != null && RangeCalculator.positive(limit)
                && port.power() != null && RangeCalculator.positive(port.power()) ? Math.min(limit, port.power()) : null;
        double needed = Math.max(0, soc.departure() - soc.arrival()) * energy.battery();
        Double time = effective == null ? null : needed / effective * 60;
        BigDecimal cost = port.price() == null ? null : BigDecimal.valueOf(needed).multiply(port.price());
        return new Charging(limit, effective, needed, time, cost);
    }
}
