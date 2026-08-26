#!/usr/bin/env bash
set -euo pipefail

CARD_TEST_ROOT=""
CARD_TEST_DATA=""
CARD_TEST_SOCKET=""
CARD_TEST_PORT="55432"
CARD_TEST_TIMEZONE="America/New_York"

cleanup() {
  local card_test_exit_code=$?
  if [[ -n "${CARD_TEST_DATA}" && -d "${CARD_TEST_DATA}" ]]; then
    pg_ctl -D "${CARD_TEST_DATA}" -m fast stop >/dev/null 2>&1 || true
  fi
  if [[ -n "${CARD_TEST_ROOT}" ]]; then
    case "${CARD_TEST_ROOT}" in
      /private/tmp/card-benefits-pg-test.*) rm -rf -- "${CARD_TEST_ROOT}" ;;
      *) echo "Refusing unsafe temporary database cleanup path" >&2 ;;
    esac
  fi
  return "${card_test_exit_code}"
}
trap cleanup EXIT

if [[ -n "${DATABASE_URL:-}" ]]; then
  PSQL=(psql -X -v ON_ERROR_STOP=1 "${DATABASE_URL}")
else
  CARD_TEST_ROOT="$(mktemp -d /private/tmp/card-benefits-pg-test.XXXXXX)"
  CARD_TEST_DATA="${CARD_TEST_ROOT}/data"
  CARD_TEST_SOCKET="${CARD_TEST_ROOT}/socket"

  case "${CARD_TEST_ROOT}" in
    /private/tmp/card-benefits-pg-test.*) ;;
    *) echo "Refusing unsafe temporary database path" >&2; exit 1 ;;
  esac

  mkdir -p "${CARD_TEST_SOCKET}"
  initdb -D "${CARD_TEST_DATA}" --auth=trust --no-locale --encoding=UTF8 >/dev/null
  pg_ctl -D "${CARD_TEST_DATA}" \
    -o "-F -k ${CARD_TEST_SOCKET} -p ${CARD_TEST_PORT} -c listen_addresses=''" \
    -w start >/dev/null

  PSQL=(psql -X -v ON_ERROR_STOP=1 -h "${CARD_TEST_SOCKET}" -p "${CARD_TEST_PORT}" -d postgres)
fi

PGTZ="${CARD_TEST_TIMEZONE}" "${PSQL[@]}" -f supabase/tests/database/bootstrap.sql >/dev/null
for migration in supabase/migrations/*.sql; do
  PGTZ="${CARD_TEST_TIMEZONE}" "${PSQL[@]}" -f "${migration}" >/dev/null
done
for preflight in supabase/tests/preflight/*.sql; do
  PGTZ="${CARD_TEST_TIMEZONE}" "${PSQL[@]}" -f "${preflight}"
done
PGTZ="${CARD_TEST_TIMEZONE}" "${PSQL[@]}" -f supabase/seed.sql >/dev/null
for database_test in supabase/tests/database/*_test.sql; do
  PGTZ="${CARD_TEST_TIMEZONE}" "${PSQL[@]}" -f "${database_test}"
done
for operator_test in supabase/tests/operator/*.sql; do
  PGTZ="${CARD_TEST_TIMEZONE}" "${PSQL[@]}" -f "${operator_test}"
done
