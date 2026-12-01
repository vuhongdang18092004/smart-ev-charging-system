package com.smart.evcharging.backend.service.ai;

import java.math.BigDecimal;
import java.math.MathContext;

final class EvEstimates {
    private static final MathContext PRECISION = MathContext.DECIMAL64;

    private EvEstimates() {}

    static boolean positive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    static BigDecimal consumption(BigDecimal stored, BigDecimal battery, BigDecimal nedc) {
        if (positive(stored)) return stored;
        return positive(battery) && positive(nedc) ? battery.divide(nedc,PRECISION) : null;
    }

    static BigDecimal energy(BigDecimal battery, BigDecimal initial, BigDecimal target) {
        return battery.multiply(target.subtract(initial).max(BigDecimal.ZERO)).stripTrailingZeros();
    }

    static BigDecimal minutes(BigDecimal energy, BigDecimal power) {
        return energy.multiply(BigDecimal.valueOf(60)).divide(power,PRECISION);
    }

    static BigDecimal range(BigDecimal energy, BigDecimal consumption) {
        return energy.divide(consumption,PRECISION);
    }
}
