package rental.controller;

import rental.dto.RentalDecisionRequest;
import rental.dto.RentalDecisionResponse;
import rental.service.RentalDecisionResult;
import rental.service.RentalDecisionService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/rental")
public class RentalController {

    private final RentalDecisionService rentalDecisionService;

    public RentalController(RentalDecisionService rentalDecisionService) {
        this.rentalDecisionService = rentalDecisionService;
    }

    @PostMapping(value = "/decide", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public RentalDecisionResponse decide(@RequestBody RentalDecisionRequest request) {
        RentalDecisionResult result = rentalDecisionService.decide(
                request.getRequestedQuantity(),
                request.isAllowPartials());
        return new RentalDecisionResponse(result.getApprovedQuantity(), result.getReason());
    }
}
