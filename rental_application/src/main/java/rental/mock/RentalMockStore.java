package rental.mock;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import rental.domain.Forecast;
import rental.domain.RentalAvailabilityInfo;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ThreadLocalRandom;

@Component
public class RentalMockStore {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    private final double successProbability;
    private final Random seededRandom;
    private final List<JsonNode> successfulForecasts;
    private final List<JsonNode> failedForecasts;
    private final List<JsonNode> successfulAvailability;
    private final List<JsonNode> failedAvailability;

    public RentalMockStore(
            @Value("${rental.mock.success-probability:0.70}") double successProbability,
            @Value("${rental.mock.seed:}") String seed
    ) {
        if (Double.isNaN(successProbability)
                || successProbability < 0.0d
                || successProbability > 1.0d) {
            throw new IllegalArgumentException(
                    "rental.mock.success-probability must be between 0.0 and 1.0");
        }
        this.successProbability = successProbability;
        this.seededRandom = parseSeed(seed);
        this.successfulForecasts = load(
                "classpath*:mock-data/success/mock1/ForecastRepository/findCurrentForecast/*.json");
        this.failedForecasts = load(
                "classpath*:mock-data/failure/mock1/ForecastRepository/findCurrentForecast/*.json");
        this.successfulAvailability = load(
                "classpath*:mock-data/success/mock2/RentalAvailabilityRepository/findCurrentAvailability/*.json");
        this.failedAvailability = load(
                "classpath*:mock-data/failure/mock2/RentalAvailabilityRepository/findCurrentAvailability/*.json");
    }

    public Forecast nextForecast() {
        JsonNode payload = choose(successfulForecasts, failedForecasts);
        return RentalMockPayloadMapper.parseForecast(payload);
    }

    public RentalAvailabilityInfo nextRentalAvailability() {
        JsonNode payload = choose(successfulAvailability, failedAvailability);
        return RentalMockPayloadMapper.parseRentalAvailability(payload);
    }

    private JsonNode choose(List<JsonNode> successes, List<JsonNode> failures) {
        boolean success = successProbability >= 1.0d
                || (successProbability > 0.0d
                    && nextDouble() < successProbability);

        if (success) {
            return randomFrom(successes);
        }

        JsonNode failure = randomFrom(failures);
        JsonNode error = failure.path("error");
        String type = error.path("type").asText("UNKNOWN_DB_ERROR");
        String message = error.path("message").asText("Simulated repository failure");
        throw new MockRepositoryFailureException(type, message);
    }

    private JsonNode randomFrom(List<JsonNode> values) {
        int index = seededRandom == null
                ? ThreadLocalRandom.current().nextInt(values.size())
                : seededRandom.nextInt(values.size());
        return values.get(index);
    }

    private double nextDouble() {
        return seededRandom == null
                ? ThreadLocalRandom.current().nextDouble()
                : seededRandom.nextDouble();
    }

    private static Random parseSeed(String seed) {
        if (seed == null || seed.trim().isEmpty()) {
            return null;
        }
        try {
            return new Random(Long.parseLong(seed.trim()));
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("rental.mock.seed must be a whole number", e);
        }
    }

    private static List<JsonNode> load(String pattern) {
        try {
            Resource[] resources = new PathMatchingResourcePatternResolver().getResources(pattern);
            Arrays.sort(resources, (left, right) ->
                    String.valueOf(left.getFilename()).compareTo(String.valueOf(right.getFilename())));
            List<JsonNode> values = new ArrayList<>();
            for (Resource resource : resources) {
                try (InputStream input = resource.getInputStream()) {
                    values.add(OBJECT_MAPPER.readTree(input));
                }
            }
            if (values.isEmpty()) {
                throw new IllegalStateException("No generated mocks found for " + pattern);
            }
            return Collections.unmodifiableList(values);
        } catch (IOException e) {
            throw new IllegalStateException("Unable to load generated mocks for " + pattern, e);
        }
    }

    public static final class MockRepositoryFailureException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        private final String failureType;

        public MockRepositoryFailureException(String failureType, String message) {
            super(message);
            this.failureType = failureType;
        }

        public String getFailureType() {
            return failureType;
        }
    }
}
