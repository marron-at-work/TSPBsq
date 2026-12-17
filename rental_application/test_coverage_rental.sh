set -u
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-50119}"
BASE_URL="http://localhost:${PORT}/api"
TESTS_DIR="${SCRIPT_DIR}/tests/input-tests"
BATCH_SIZE=32

if command -v tput >/dev/null 2>&1 && [[ -t 1 ]]; then
  GREEN="$(tput setaf 2)"
  NC="$(tput sgr0)"
else
  GREEN=""
  NC=""
fi

handle_api_response() {
  local status_code=$1

  if [[ ! "${status_code}" =~ ^[0-9]{3}$ ]]; then
    echo "Error: Invalid/missing status code ${status_code}"
  elif [[ "${status_code}" -eq 200 || "${status_code}" -eq 201 || "${status_code}" -eq 204 ]]; then
    echo "Success"
  else
    echo "Error: Unexpected status code ${status_code}"
  fi
}

echo
echo "${GREEN}Rental - Using generated tests from:${NC} ${TESTS_DIR}"
echo "Base URL: ${BASE_URL}"
echo "Port:     ${PORT}"

call_api_rental() {
  local verb=$1
  local endpoint=$2
  local body_file=$3

  echo
  echo "${GREEN}Rental - Calling ${verb} ${endpoint} with $(basename "${body_file}")${NC}"

  local status_code
  status_code=$(curl -sS -o /dev/null -w "%{http_code}" \
    --connect-timeout 5 \
    -X "${verb}" \
    "${BASE_URL}${endpoint}" \
    -H "Content-Type: application/json" \
    --data @"${body_file}")

  if [[ -z "${status_code}" ]]; then
    status_code="000"
  fi
  echo "Status code: ${status_code}"

  handle_api_response "${status_code}"
}

test_count=0
while IFS= read -r verb_dir; do
  verb=$(basename "${verb_dir}")
  rel="${verb_dir#${TESTS_DIR}/}"
  rel="${rel#*/}"
  endpoint="/${rel%/${verb}}"

  echo
  echo "Starting tests in: ${verb_dir}"

  while IFS= read -r -d '' file; do
    call_api_rental "${verb}" "${endpoint}" "${file}"
    test_count=$((test_count + 1))
    if ((test_count % BATCH_SIZE == 0)); then
      echo "Completed ${test_count} tests."
    fi
  done < <(find "${verb_dir}" -maxdepth 1 -type f -name '*.json' -print0 | sort -zV)
done < <(
  find "${TESTS_DIR}" \
    -type d -regex '.*/\(GET\|POST\|PUT\|DELETE\)$' -print 2>/dev/null | sort -V
)

if ((test_count == 0)); then
  echo "ERROR: No generated rental tests were found in ${TESTS_DIR}." >&2
  exit 1
fi

echo
echo "Executed ${test_count} generated tests."
