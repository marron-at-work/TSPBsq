package rental.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

public class RentalDecisionRequest {
    private final long requestedQuantity;
    private final boolean allowPartials;

    @JsonCreator
    public RentalDecisionRequest(
            @JsonProperty("requestedQuantity") long requestedQuantity,
            @JsonProperty("allowPartials") boolean allowPartials) {
        this.requestedQuantity = requestedQuantity;
        this.allowPartials = allowPartials;
    }

    public long getRequestedQuantity() {
        return requestedQuantity;
    }

    public boolean isAllowPartials() {
        return allowPartials;
    }
}
