package rental.repository;

import org.springframework.stereotype.Repository;
import rental.domain.Forecast;
import rental.mock.RentalMockStore;

import java.util.Optional;

@Repository
public class ForecastRepository {

    private final RentalMockStore mockStore;

    public ForecastRepository(RentalMockStore mockStore) {
        this.mockStore = mockStore;
    }

    public Optional<Forecast> findCurrentForecast() {
        return Optional.of(mockStore.nextForecast());
    }
}
