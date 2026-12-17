package rental.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

public class Forecast {
    private final TempRange temp;
    private final WindSpeedInfo winds;
    private final ForecastDetail info;

    @JsonCreator
    public Forecast(
            @JsonProperty("temp") TempRange temp,
            @JsonProperty("winds") WindSpeedInfo winds,
            @JsonProperty("info") ForecastDetail info) {
        this.temp = temp;
        this.winds = winds;
        this.info = info;
    }

    public TempRange getTemp() {
        return temp;
    }

    public WindSpeedInfo getWinds() {
        return winds;
    }

    public ForecastDetail getInfo() {
        return info;
    }
}
