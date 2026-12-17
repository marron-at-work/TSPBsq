package rental.service;

import org.springframework.stereotype.Service;
import rental.domain.Forecast;
import rental.repository.ForecastRepository;

@Service
public class ForecastServiceImpl implements ForecastService {

    private final ForecastRepository forecastRepository;

    public ForecastServiceImpl(ForecastRepository forecastRepository) {
        this.forecastRepository = forecastRepository;
    }

    @Override
    public Forecast getCurrentForecast() {
        return forecastRepository.findCurrentForecast()
                .orElseThrow(() -> new IllegalStateException("No forecast configured in database"));
    }
}
