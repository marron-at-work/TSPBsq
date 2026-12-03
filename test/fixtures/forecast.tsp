import "typespec-bosque";

using Bosque;

@service(#{ title: "Weather Forecast Service" })
namespace Weather;

@invariant("Regex::accepts(/[0-9]{5}/, $value)")
@doc("A simple zipcode is a 5-digit US zipcode")
scalar SimpleZipcode extends string;

scalar Fahrenheit extends int32;
scalar Mph extends int32;

@minValue(0) @maxValue(100)
scalar Percentage extends int32;

@invariant("$low.value <= $high.value")
model TempRange {
    low: Fahrenheit;
    high: Fahrenheit;
}

@invariant("$min.value <= $max.value")
model WindSpeedRange {
    min: Mph;
    max: Mph;
}

@invariant("$hourly.empty() | $hourly.size() == 12n")
model Forecast {
    location: SimpleZipcode;
    temp: TempRange;
    windSpeed: WindSpeedRange;
    hourly: Array<Percentage>;
}

@doc("Takes a zipcode or IATA airport code and returns the corresponding weather forecast")
@pre("Regex::accepts(/([A-Z]{3})|([0-9]{5}(\"-\"[0-9]{4})?)/, location)")
@post("Regex::accepts(/[0-9]{5}(\"-\"[0-9]{4})?/, location) ==> location.startsWith<String>($return.location.value)")
op getForecast(location: string): Forecast;
