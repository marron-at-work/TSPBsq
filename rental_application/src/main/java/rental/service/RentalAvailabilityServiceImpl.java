package rental.service;

import org.springframework.stereotype.Service;
import rental.domain.RentalAvailabilityInfo;
import rental.repository.RentalAvailabilityRepository;

@Service
public class RentalAvailabilityServiceImpl implements RentalAvailabilityService {

    private final RentalAvailabilityRepository rentalAvailabilityRepository;

    public RentalAvailabilityServiceImpl(RentalAvailabilityRepository rentalAvailabilityRepository) {
        this.rentalAvailabilityRepository = rentalAvailabilityRepository;
    }

    @Override
    public RentalAvailabilityInfo getCurrentAvailability() {
        return rentalAvailabilityRepository.findCurrentAvailability()
                .orElseThrow(() -> new IllegalStateException("No rental availability configured in database"));
    }
}
