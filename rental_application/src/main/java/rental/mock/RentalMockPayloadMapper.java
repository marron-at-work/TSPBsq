package rental.mock;

import com.fasterxml.jackson.databind.JsonNode;
import rental.domain.Forecast;
import rental.domain.ForecastDetail;
import rental.domain.RentalAvailabilityInfo;
import rental.domain.TempRange;
import rental.domain.WindDirection;
import rental.domain.WindSpeedInfo;

final class RentalMockPayloadMapper {

    private RentalMockPayloadMapper() {
    }

    static Forecast parseForecast(JsonNode root) {
        JsonNode forecast = extract(root, "forecast");
        if (forecast == null || !forecast.isObject()) {
            throw new IllegalArgumentException("Generated forecast mock has no forecast object");
        }

        JsonNode temp = unwrap(forecast.get("temp"));
        JsonNode winds = unwrap(forecast.get("winds"));
        if (temp == null || !temp.isObject() || winds == null || !winds.isObject()) {
            throw new IllegalArgumentException("Generated forecast mock has invalid temp or winds");
        }

        TempRange tempRange = new TempRange(
                temp.path("low").asInt(0),
                temp.path("high").asInt(0));
        WindSpeedInfo windInfo = new WindSpeedInfo(
                winds.path("min").asLong(0L),
                winds.path("max").asLong(0L),
                enumValue(WindDirection.class, winds.path("windDirection").asText(), WindDirection.north));
        ForecastDetail detail = enumValue(
                ForecastDetail.class,
                forecast.path("info").asText(),
                ForecastDetail.sun);

        return new Forecast(tempRange, windInfo, detail);
    }

    static RentalAvailabilityInfo parseRentalAvailability(JsonNode root) {
        JsonNode info = extract(root, "rentalinfo");
        if (info == null || !info.isObject()) {
            throw new IllegalArgumentException("Generated availability mock has no rentalinfo object");
        }
        return new RentalAvailabilityInfo(
                info.path("inventory").asLong(0L),
                info.path("reservations").asLong(0L),
                info.path("returns").asLong(0L));
    }

    private static JsonNode extract(JsonNode root, String key) {
        JsonNode node = unwrap(root);
        if (node != null && node.isObject() && node.has(key)) {
            return unwrap(node.get(key));
        }
        return null;
    }

    private static JsonNode unwrap(JsonNode node) {
        JsonNode current = node;
        while (current != null && current.isObject()) {
            if (current.has("ret")) {
                current = current.get("ret");
            } else if (current.has("value")) {
                current = current.get("value");
            } else {
                break;
            }
        }
        return current;
    }

    private static <E extends Enum<E>> E enumValue(Class<E> type, String value, E fallback) {
        try {
            return Enum.valueOf(type, value);
        } catch (RuntimeException ignored) {
            return fallback;
        }
    }
}
