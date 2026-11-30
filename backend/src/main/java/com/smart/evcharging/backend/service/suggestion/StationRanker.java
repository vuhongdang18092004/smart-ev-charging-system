package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;

import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

public final class StationRanker {
    private StationRanker() {}

    public record Weights(double d, double t, double c) {
        public static Weights normalized(double d, double t, double c) {
            double sum = d + t + c;
            if (!Double.isFinite(sum) || sum <= 0 || d < 0 || t < 0 || c < 0) throw new IllegalArgumentException();
            return new Weights(d/sum, t/sum, c/sum);
        }
    }
    public record Option<T>(UUID stationId, UUID connectorId, Criteria raw, T value) {}
    public record Ranked<T>(Option<T> option, Criteria normalized, double score) {}
    private record Limits(double min, double max) {
        Double normalized(Double value) {
            if (value == null) return null;
            return min == max ? 0 : (value - min) / (max - min);
        }
    }

    public static <T> boolean eligible(Option<T> option, Weights w) {
        Criteria c = option.raw();
        return (w.d() == 0 || c.distance() != null) && (w.t() == 0 || c.time() != null)
                && (w.c() == 0 || c.cost() != null);
    }

    public static <T> List<Ranked<T>> rank(List<Option<T>> input, Weights weights, int topK) {
        var options = input.stream().filter(o -> eligible(o, weights)).toList();
        var distances = limits(options.stream().map(o -> o.raw().distance()).toList());
        var times = limits(options.stream().map(o -> o.raw().time()).toList());
        var costs = limits(options.stream().map(o -> o.raw().cost()).toList());
        Comparator<Double> metric = Comparator.nullsLast(Double::compare);
        var order = Comparator.<Ranked<T>>comparingDouble(Ranked::score)
                .thenComparing(r -> r.option().raw().time(), metric)
                .thenComparing(r -> r.option().raw().cost(), metric)
                .thenComparing(r -> r.option().raw().distance(), metric)
                .thenComparing(r -> r.option().stationId()).thenComparing(r -> r.option().connectorId());
        var seen = new HashSet<UUID>();
        return options.stream().map(o -> {
            Criteria raw = o.raw();
            var n = new Criteria(distances.normalized(raw.distance()), times.normalized(raw.time()), costs.normalized(raw.cost()));
            return new Ranked<>(o, n, weighted(weights.d(), n.distance())
                    + weighted(weights.t(), n.time()) + weighted(weights.c(), n.cost()));
        }).sorted(order).filter(r -> seen.add(r.option().stationId())).limit(topK).toList();
    }

    private static Limits limits(List<Double> values) {
        var stats = values.stream().filter(v -> v != null).mapToDouble(Double::doubleValue).summaryStatistics();
        return new Limits(stats.getMin(), stats.getMax());
    }

    private static double weighted(double weight, Double value) {
        return weight == 0 ? 0 : weight * value;
    }
}
