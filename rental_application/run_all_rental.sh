set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}"

export PORT="${PORT:-50119}"
export RENTAL_MOCK_SUCCESS_PROBABILITY="${RENTAL_MOCK_SUCCESS_PROBABILITY:-1.0}"
export RENTAL_MOCK_SEED="${RENTAL_MOCK_SEED:-6}"

JACOCO_VERSION="0.8.10"
JACOCO_AGENT_PATH="${SCRIPT_DIR}/tools/org.jacoco.agent-${JACOCO_VERSION}-runtime.jar"
EXEC_FILE="${SCRIPT_DIR}/target/jacoco.exec"
REPORT_PATH="${SCRIPT_DIR}/target/site/jacoco/index.html"
JAR_PATH="${SCRIPT_DIR}/target/rental-1.0.0.jar"
APP_PID=""

stop_app() {
  if [[ -z "${APP_PID}" ]]; then
    return
  fi

  if kill -0 "${APP_PID}" 2>/dev/null; then
    echo "Stopping rental application..."
    kill -TERM "${APP_PID}" 2>/dev/null || true
  fi
  wait "${APP_PID}" 2>/dev/null || true
  APP_PID=""
}

trap stop_app EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "Building rental application..."
mvn clean package

echo "Starting rental application on port ${PORT}..."
java \
  -Ddebug=false \
  "-javaagent:${JACOCO_AGENT_PATH}=destfile=${EXEC_FILE},append=false,dumponexit=true" \
  "-Dserver.port=${PORT}" \
  -jar "${JAR_PATH}" &
APP_PID=$!

echo "Waiting for the application..."
ready=false
for _ in {1..60}; do
  if curl -s -o /dev/null --max-time 1 "http://localhost:${PORT}/"; then
    ready=true
    break
  fi
  if ! kill -0 "${APP_PID}" 2>/dev/null; then
    wait "${APP_PID}" 2>/dev/null || true
    APP_PID=""
    echo "ERROR: Rental application exited before becoming ready." >&2
    exit 1
  fi
  sleep 1
done

if [[ "${ready}" != "true" ]]; then
  echo "ERROR: Rental application did not become ready within 60 seconds." >&2
  exit 1
fi

echo "Running generated rental tests..."
"${SCRIPT_DIR}/test_coverage_rental.sh"

stop_app

if [[ ! -s "${EXEC_FILE}" ]]; then
  echo "ERROR: JaCoCo execution data was not created: ${EXEC_FILE}" >&2
  exit 1
fi

echo "Generating JaCoCo report..."
mvn org.jacoco:jacoco-maven-plugin:"${JACOCO_VERSION}":report \
  -Djacoco.dataFile="${EXEC_FILE}"

if [[ ! -f "${REPORT_PATH}" ]]; then
  echo "ERROR: JaCoCo report was not created: ${REPORT_PATH}" >&2
  exit 1
fi

echo "Run completed successfully."
echo "JaCoCo report: ${REPORT_PATH}"
