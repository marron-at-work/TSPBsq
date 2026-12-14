import "typespec-bosque";

import "./forecast.tsp";

using Bosque;
using Weather;

@minValue(0)
scalar Quantity extends int32;

model RentalResponse {
    confirmed: boolean;
    quantity: Quantity;
}

@doc("Takes a zipcode or IATA airport code, the desired quantity, and whether partial fulfillment is acceptable, and returns a confirmation or rejection of the rental request")
@pre("Regex::accepts(/([A-Z]{3})|([0-9]{5}(\"-\"[0-9]{4})?)/, location)")
@pre("quantity > 0i<Quantity>")
@post("$return.confirmed & partialok ==> 0i<Quantity> < $return.quantity & $return.quantity <= quantity")
@post("$return.confirmed & !partialok ==> $return.quantity == quantity")
op processRentalRequest(location: string, quantity: Quantity, partialok: boolean): RentalResponse;
