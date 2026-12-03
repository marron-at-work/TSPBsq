import "typespec-bosque";

using Bosque;

@service(#{ title: "Weather Forecast Service" })
namespace Weather;

@pattern("^[0-9]{5}$")
@doc("A simple zipcode is a 5-digit US zipcode")
scalar SimpleZipcode extends string;

scalar Fahrenheit extends int32;
scalar Mph extends int32;

@minValue(0) @maxValue(100)
scalar Percentage extends int32;

@invariant("$low <= $high")
model TempRange { 
    low: Fahrenheit; 
    high: Fahrenheit; 
}

@invariant("$min <= $max")
model WindSpeedRange { 
    min: Mph; max: Mph; 
}

@invariant("$hourly.empty() | $hourly.size() == 12")
model Forecast {
    location: SimpleZipcode;
    temp: TempRange;
    windSpeed: WindSpeedRange;
    hourly: Array<Percentage>;
}

@doc("Takes a zipcode or IATA airport code and returns the corresponding weather forecast")
@pre("/([A-Z]{3})|([0-9]{5}(-[0-9]{4})?)/.accepts(location)")
@post("/[0-9]{5}(-[0-9]{4})?/.accepts(location) ==> location.startsWith<string>($return.location.value)")
op getForecast(location: string): Forecast;
