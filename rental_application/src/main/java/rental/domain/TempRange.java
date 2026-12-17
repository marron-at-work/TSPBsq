package rental.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

public class TempRange {
    private final int low;
    private final int high;

    @JsonCreator
    public TempRange(@JsonProperty("low") int low, @JsonProperty("high") int high) {
        this.low = low;
        this.high = high;
    }

    public int getLow() {
        return low;
    }

    public int getHigh() {
        return high;
    }
}
