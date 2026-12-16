#!/bin/bash
# Runs the migration + behavioural test against a local Postgres.
# Usage: PGHOST=/path/to/socket PGPORT=5499 PGUSER=postgres supabase/tests/run.sh
# Expects 6 lines containing ERROR in the output (the guarded operations).
set -e
cd "$(dirname "$0")/../.."
psql -q -c "drop database if exists ts_test;" postgres
psql -q -c "create database ts_test;" postgres
psql -q -v ON_ERROR_STOP=1 -d ts_test -f supabase/tests/00_stub_supabase.sql
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d ts_test -f "$f"; done
psql -d ts_test -f supabase/tests/schema_test.sql > /tmp/ts_test.out 2>&1 || true
n=$(grep -c ERROR /tmp/ts_test.out || true)
echo "guarded operations that failed as expected: $n (expected 6)"
[ "$n" = "6" ]
