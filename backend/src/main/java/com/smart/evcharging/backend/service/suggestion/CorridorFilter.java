package com.smart.evcharging.backend.service.suggestion;

import static com.smart.evcharging.backend.service.suggestion.SuggestionData.*;

import java.util.Comparator;
import java.util.List;

public final class CorridorFilter {
    private static final double EARTH_KM = 6371.0088;
    private final List<Point> points;
    private final double[] cumulative;
    private final double roadDistance;

    public CorridorFilter(Route route) {
        points = List.copyOf(route.points());
        if (points.size() < 2 || points.stream().anyMatch(point -> !point.valid())) throw new IllegalArgumentException();
        cumulative = new double[points.size()];
        for (int i = 1; i < points.size(); i++) {
            cumulative[i] = cumulative[i - 1] + distance(points.get(i - 1), points.get(i));
        }
        roadDistance = route.distanceKm();
        if (length() == 0 && roadDistance > 0) throw new IllegalArgumentException();
    }

    public static Bounds bounds(List<Point> points, double km) {
        double latitudePad = Math.toDegrees(km / EARTH_KM);
        double south = Math.max(-90, points.stream().min(Comparator.comparingDouble(Point::latitude))
                .orElseThrow().latitude() - latitudePad);
        double north = Math.min(90, points.stream().max(Comparator.comparingDouble(Point::latitude))
                .orElseThrow().latitude() + latitudePad);
        double low = points.stream().mapToDouble(Point::longitude).min().orElseThrow();
        double high = points.stream().mapToDouble(Point::longitude).max().orElseThrow();
        double cosine = Math.cos(Math.toRadians(Math.max(Math.abs(south), Math.abs(north))));
        double longitudePad = Math.toDegrees(km / EARTH_KM / cosine);
        if (low - longitudePad < -180 || high + longitudePad > 180 || high - low > 180) {
            return new Bounds(south, north, -180, 180);
        }
        return new Bounds(south, north, low - longitudePad, high + longitudePad);
    }

    public Projection project(Point point) {
        Projection best = null;
        for (int i = 0; i < points.size() - 1; i++) {
            Point a = points.get(i), b = points.get(i + 1);
            double scale = Math.cos(Math.toRadians((a.latitude() + b.latitude() + point.latitude()) / 3));
            double x = longitudeDifference(b.longitude() - a.longitude()) * scale;
            double y = b.latitude() - a.latitude();
            double norm = x * x + y * y;
            double ratio = norm == 0 ? 0 : clamp((x * longitudeDifference(point.longitude() - a.longitude()) * scale
                    + y * (point.latitude() - a.latitude())) / norm);
            Point projected = interpolate(a, b, ratio);
            double distance = distance(point, projected);
            double geometryKm = cumulative[i] + ratio * (cumulative[i + 1] - cumulative[i]);
            if (best == null || distance < best.distanceToRouteKm()) {
                best = new Projection(projected, distance, length() == 0 ? 0 : geometryKm / length() * roadDistance, i);
            }
        }
        return best;
    }

    public Projection reservePoint(double range) {
        double target = Math.min(range, roadDistance);
        if (roadDistance == 0 || target == 0) return new Projection(points.getFirst(), 0, target, 0);
        double goal = target / roadDistance * length();
        for (int i = 0; i < points.size() - 1; i++) {
            double segment = cumulative[i + 1] - cumulative[i];
            if (segment > 0 && goal <= cumulative[i + 1]) {
                return new Projection(interpolate(points.get(i), points.get(i + 1),
                        clamp((goal - cumulative[i]) / segment)), 0, target, i);
            }
        }
        return new Projection(points.getLast(), 0, target, points.size() - 2);
    }

    private double length() {
        return cumulative[cumulative.length - 1];
    }

    public static double distance(Point a, Point b) {
        double dLat = Math.toRadians(b.latitude() - a.latitude());
        double dLng = Math.toRadians(longitudeDifference(b.longitude() - a.longitude()));
        double h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(Math.toRadians(a.latitude()))
                * Math.cos(Math.toRadians(b.latitude())) * Math.pow(Math.sin(dLng / 2), 2);
        return 2 * EARTH_KM * Math.asin(Math.sqrt(clamp(h)));
    }

    private static Point interpolate(Point a, Point b, double ratio) {
        return new Point(a.latitude() + ratio * (b.latitude() - a.latitude()),
                longitudeDifference(a.longitude() + ratio * longitudeDifference(b.longitude() - a.longitude())));
    }

    private static double longitudeDifference(double degrees) {
        return Math.IEEEremainder(degrees, 360);
    }

    private static double clamp(double value) {
        return Math.max(0, Math.min(1, value));
    }
}
