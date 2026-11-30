package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;

import com.smart.evcharging.backend.config.StationSuggestionProperties;

public final class RangeCalculator {
    private RangeCalculator() {}

    public static Energy calculate(Trip trip, StationSuggestionProperties settings) {
        double battery = trip.battery();
        Double supplied = trip.consumption();
        if (!positive(battery)) throw new IllegalArgumentException();
        double base = supplied != null && positive(supplied) ? supplied
                : trip.nedcKm() > 0 ? battery / trip.nedcKm() : 0;
        double target = trip.targetSoc() == null ? settings.defaultTargetSoc() : trip.targetSoc();
        double reserve = trip.reserveSoc() == null ? settings.reserveSoc() : trip.reserveSoc();
        double initial = trip.initialSoc();
        double safety = settings.energySafetyFactor();
        double consumption = base * (1 + safety);
        if (!positive(consumption) || !soc(initial) || !soc(target) || !soc(reserve)
                || target <= reserve || !Double.isFinite(safety) || safety < 0) throw new IllegalArgumentException();
        double first = Math.max(0, (initial - reserve) * battery / consumption);
        double next = (target - reserve) * battery / consumption;
        if (!Double.isFinite(first) || !positive(next)) throw new IllegalArgumentException();
        return new Energy(battery, initial, target, reserve, consumption, first, next);
    }

    public static boolean positive(double value) {
        return Double.isFinite(value) && value > 0;
    }

    private static boolean soc(double value) {
        return Double.isFinite(value) && value >= 0 && value <= 1;
    }
}
