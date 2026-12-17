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

        if (approved && !allowPartials
                && approvedQuantity != requestedQuantity) {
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