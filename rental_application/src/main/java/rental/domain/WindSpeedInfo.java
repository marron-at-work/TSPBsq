package rental.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

public class WindSpeedInfo {
    private final long min;
    private final long max;
    private final WindDirection windDirection;

    @JsonCreator
    public WindSpeedInfo(
            @JsonProperty("min") long min,
            @JsonProperty("max") long max,
            @JsonProperty("windDirection") WindDirection windDirection) {
        this.min = min;
        this.max = max;
        this.windDirection = windDirection;
    }

    public long getMin() {
        return min;
    }

    public long getMax() {
        return max;
    }

    public WindDirection getWindDirection() {
        return windDirection;
    }
}
