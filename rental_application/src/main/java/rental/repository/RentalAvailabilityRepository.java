package rental.repository;

import org.springframework.stereotype.Repository;
import rental.domain.RentalAvailabilityInfo;
import rental.mock.RentalMockStore;

import java.util.Optional;

@Repository
public class RentalAvailabilityRepository {

    private final RentalMockStore mockStore;

    public RentalAvailabilityRepository(RentalMockStore mockStore) {
        this.mockStore = mockStore;
    }

    public Optional<RentalAvailabilityInfo> findCurrentAvailability() {
        return Optional.of(mockStore.nextRentalAvailability());
    }
}
