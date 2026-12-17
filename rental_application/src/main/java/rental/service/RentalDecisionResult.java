package rental.service;

import rental.domain.Reason;

public class RentalDecisionResult {
    private final long approvedQuantity;
    private final Reason reason;

    public RentalDecisionResult(long approvedQuantity, Reason reason) {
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
