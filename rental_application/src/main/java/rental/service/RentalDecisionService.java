package rental.service;

import org.springframework.stereotype.Service;
import rental.domain.*;

@Service
public class RentalDecisionService {

    private final ForecastService forecastService;
    private final RentalAvailabilityService rentalAvailabilityService;

    public RentalDecisionService(ForecastService forecastService, RentalAvailabilityService rentalAvailabilityService) {
        this.forecastService = forecastService;
        this.rentalAvailabilityService = rentalAvailabilityService;
    }


    public RentalDecisionResult decide(long requestedQuantity, boolean allowPartials) {
        Forecast forecast = forecastService.getCurrentForecast();
        RentalAvailabilityInfo rentalInfo = rentalAvailabilityService.getCurrentAvailability();
        return main(forecast, rentalInfo, requestedQuantity, allowPartials);
    }

    public RentalDecisionResult main(
             Forecast forecast,
            RentalAvailabilityInfo rentalInfo,
            long requestedQuantity,
            boolean allowPartials) {

        //requires
        if (requestedQuantity <= 0) {
            throw new FailedRequiresException(
                    "exception msg");
        }
        
        RentalDecisionResult decision = handleRental(
                forecast, rentalInfo, requestedQuantity, allowPartials);

        //ensures 
        boolean approved = decision.getReason() == Reason.approved;
        long approvedQuantity = decision.getApprovedQuantity();

        if (approved && allowPartials
                && !(approvedQuantity > 0
                     && approvedQuantity <= requestedQuantity)) {
            throw new FailedEnsuresException("exception");
        }

        return decision;
    }

    private static RentalDecisionResult handleRental(
            Forecast forecast,
            RentalAvailabilityInfo rentalInfo,
            long requestedQuantity,
            boolean allowPartials) {

        //handle weather call

        boolean isClosed =
                categorizeWinds(forecast.getWinds().getMax())
                        == WindCategory.dangerous
                || forecast.getInfo() == ForecastDetail.thunderstorms;

        if (isClosed) {
            return new RentalDecisionResult(
                    0L, Reason.closedDueToConditions);
        }

        long availability =
                rentalInfo.getInventory() + rentalInfo.getReturns()
                - rentalInfo.getReservations();

        

        if (availability < requestedQuantity) {
            if (allowPartials) {
                return new RentalDecisionResult(
                        availability, Reason.approved);
            }

            return new RentalDecisionResult(
                    0L, Reason.insufficientAvailability);
        }

        return new RentalDecisionResult(
                requestedQuantity, Reason.approved);
    }

    public static final class FailedRequiresException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public FailedRequiresException(String message) {
            super(message);
        }
    }

    public static final class FailedEnsuresException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public FailedEnsuresException(String message) {
            super(message);
        }
    }

    private static WindCategory categorizeWinds(long windSpeed) {
        if (windSpeed < 10) {
            return WindCategory.calm;
        }
        if (windSpeed < 20) {
            return WindCategory.high;
        }
        if (windSpeed < 30) {
            return WindCategory.windy;
        }
        return WindCategory.dangerous;
    }

}
