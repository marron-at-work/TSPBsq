# Standalone Rental Service

This project contains the rental API, already-generated tests, and
repository mocks. It replays those mocks at runtime and does
not need a db or test generation.


## Run all generated tests and create coverage

Navigate to the rental_application directory and run the script:

```bash
./run_all_rental.sh
```

The script performs these steps automatically:

1. Builds the application.
2. Starts it on port `50119` with the bundled JaCoCo agent.
3. Executes every JSON file under `tests/input-tests/`.
4. Replays mocks.
5. Stops the application and generates the JaCoCo HTML report.

The coverage report is written to:

target/site/jacoco/index.html



