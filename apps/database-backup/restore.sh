#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 4 ]]; then
  echo 'Usage: bash restore.sh archive.dump.age identity.txt roles.sql schema.dump' >&2
  exit 2
fi

target=$(docker run --rm -d --network none --log-driver none \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-trixie)
trap 'docker rm -f "$target" >/dev/null' EXIT

stage='decrypt archive'
trap 'echo "Recovery failed during $stage" >&2' ERR

# An authenticated stream can still fail on its last chunk. Finish age before running pg_restore.
age --decrypt --identity "$2" "$1" 2>/dev/null |
  docker exec -i "$target" sh -c 'umask 077; cat > /tmp/archive.dump'

stage='start PostgreSQL'
docker exec "$target" timeout 60 sh -c \
  'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done'

stage='create roles'
docker exec -i "$target" psql -X -U postgres -v ON_ERROR_STOP=1 <"$3" >/dev/null 2>&1
restore=(docker exec -i "$target" pg_restore -U postgres -d postgres --single-transaction)
stage='create schema'
"${restore[@]}" --section=pre-data <"$4" 2>/dev/null
stage='load data'
"${restore[@]}" --data-only --no-owner --no-acl /tmp/archive.dump 2>/dev/null
docker exec "$target" rm /tmp/archive.dump
stage='apply constraints and policies'
"${restore[@]}" --section=post-data <"$4" 2>/dev/null
trap - EXIT
echo "$target"
