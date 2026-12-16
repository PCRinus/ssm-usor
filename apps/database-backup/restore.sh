#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 4 ]]; then
  echo 'Usage: bash restore.sh archive.dump.age identity.txt roles.sql schema.dump' >&2
  exit 2
fi

target=$(docker run --rm -d --network none --log-driver none \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49)
trap 'docker rm -fv "$target" >/dev/null' EXIT

stage='decrypt archive'
trap 'echo "Recovery failed during $stage" >&2' ERR

# An authenticated stream can still fail on its last chunk. Finish age before executing any SQL.
age --decrypt --identity "$2" "$1" 2>/dev/null |
  docker exec -i "$target" sh -c 'umask 077; cat > /tmp/archive.sql'

stage='start PostgreSQL'
docker exec "$target" timeout 60 sh -c \
  'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done'

stage='create roles'
docker exec -i "$target" psql -X -U postgres -v ON_ERROR_STOP=1 <"$3" >/dev/null
restore=(docker exec -i "$target" pg_restore -U postgres -d postgres --single-transaction)
stage='create schema'
"${restore[@]}" --section=pre-data <"$4"
stage='load data'
docker exec "$target" psql -Xq -U postgres --single-transaction -v ON_ERROR_STOP=1 \
  -f /tmp/archive.sql >/dev/null 2>&1
docker exec "$target" rm /tmp/archive.sql
stage='apply constraints and policies'
"${restore[@]}" --section=post-data <"$4"
stage='verify disabled recording'
docker exec -i "$target" psql -Xq -U postgres -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  if to_regclass('private.file_backup_deployment') is not null then
    if exists (select from private.file_backup_deployment) then
      raise exception 'Recording enabled in restore';
    end if;
  end if;
end;
$$;
SQL
trap - EXIT
echo "$target"
