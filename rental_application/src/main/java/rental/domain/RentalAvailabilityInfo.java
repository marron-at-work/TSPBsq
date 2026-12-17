package rental.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

public class RentalAvailabilityInfo {
    private final long inventory;
    private final long reservations;
    private final long returns;

    @JsonCreator
    public RentalAvailabilityInfo(
            @JsonProperty("inventory") long inventory,
            @JsonProperty("reservations") long reservations,
            @JsonProperty("returns") long returns) {
        this.inventory = inventory;
        this.reservations = reservations;
        this.returns = returns;
    }

    public long getInventory() {
        return inventory;
    }

    public long getReservations() {
        return reservations;
    }

    public long getReturns() {
        return returns;
    }
}
