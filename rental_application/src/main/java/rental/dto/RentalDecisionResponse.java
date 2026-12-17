package rental.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import rental.domain.Reason;

public class RentalDecisionResponse {
    private final long approvedQuantity;
    private final Reason reason;

    @JsonCreator
    public RentalDecisionResponse(
            @JsonProperty("approvedQuantity") long approvedQuantity,
            @JsonProperty("reason") Reason reason) {
        this.approvedQuantity = approvedQuantity;
        this.reason = reason;
    }

    public long getApprovedQuantity() {
        return approvedQuantity;
    }

    public Reason getReason() {
        return reason;
    }
}
