#!/usr/bin/env bash
set -euo pipefail
pnpm --filter @ssm-usor/contracts build
umask 077
source_id=
exporter=
target=
work=$(mktemp -d)
image="database-export-drill-$$-$RANDOM"
network=$(docker network create --internal "$image")

# Bash 3.2 can continue after a false [[ ... ]] even under set -e.
fail() {
  echo "Drill failed: $1" >&2
  exit 1
}

cleanup() {
  set +e
  for id in "$source_id" "$exporter" "$target"; do
    if [[ -n "$id" ]]; then docker rm -fv "$id" >/dev/null; fi
  done
  docker network rm "$network" >/dev/null
  docker image rm "$image" >/dev/null
  rm -rf "$work"
}
trap cleanup EXIT
remove_database() {
  local volume
  volume=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$1")
  [[ -n "$volume" ]] || fail 'missing database volume'
  docker rm -fv "$1" >/dev/null
  if docker volume inspect "$volume" >/dev/null 2>&1; then
    echo 'Drill database volume was not removed' >&2
    exit 1
  fi
}
docker build -q -t "$image" container >/dev/null
source_id=$(docker run --rm -d --network "$network" --network-alias source \
  -e POSTGRES_PASSWORD=synthetic-admin postgres:17-trixie@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49 bash -ec '
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=source \
      -keyout /tmp/key -out /tmp/cert 2>/dev/null
    chown postgres /tmp/key
    chmod 600 /tmp/key
    exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/cert -c ssl_key_file=/tmp/key')
docker exec "$source_id" timeout 60 sh -c \
  'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done'
sql=(docker exec -i "$source_id" psql -Xq -U postgres -v ON_ERROR_STOP=1)
echo 'create role authenticated nologin;' > "$work/roles.sql"
"${sql[@]}" < "$work/roles.sql"
"${sql[@]}" < test/schema.sql
docker exec "$source_id" pg_dump -U postgres -Fc --schema-only > "$work/schema.dump"
"${sql[@]}" <<'SQL'
alter table auth.users rename column email to old_email;
alter table auth.users rename column encrypted_password to email;
alter table auth.users rename column old_email to encrypted_password;
alter table auth.identities drop column extra;
create role database_export login bypassrls password 'synthetic-password';
SQL
"${sql[@]}" < export-access.sql
"${sql[@]}" <<'SQL'
insert into auth.users (id,email,encrypted_password) values (1,'canary@example.invalid','synthetic-hash');
insert into auth.identities values (1,'email');
insert into auth.mfa_factors values (1,'synthetic-factor');
insert into auth.sessions values ('excluded');
insert into auth.refresh_tokens values ('excluded');
insert into storage.objects values ('excluded');
insert into public.signed_sheets (organization_id,signer,digest)
  values ('10000000-0000-4000-8000-000000000001',1,'sheet-a'),
         ('20000000-0000-4000-8000-000000000002',1,'sheet-b');
insert into audit.events values (1);
insert into private.records values (42);
insert into private.file_backup_snapshots values (1);
insert into private.file_backup_snapshot_items values (1);
insert into private.file_backup_deployment values (true);
insert into supabase_migrations.schema_migrations values ('20261216');
SQL

docker run --rm --network none "$image" age-keygen > "$work/key" 2>/dev/null
export AGE_RECIPIENT EXPORT_ROOT_CA
AGE_RECIPIENT=$(age-keygen -y "$work/key")
EXPORT_ROOT_CA=$(docker exec "$source_id" cat /tmp/cert)
start_exporter() {
  exporter=$(docker run --rm -d --network "$network" -e PGHOST=source -e PGPASSWORD=synthetic-password \
    -e EXPORT_ROOT_CA -e AGE_RECIPIENT "$image")
  docker exec -i "$exporter" timeout 15 python3 - <<'PYTHON'
import http.client, time
while True:
    try:
        conn = http.client.HTTPConnection("localhost", 8080, timeout=2)
        conn.request("GET", "/")
        assert conn.getresponse().status == 204
        break
    except ConnectionRefusedError:
        time.sleep(0.1)
PYTHON
}

request() {
  docker exec -i "$exporter" python3 - "$1" <<'PY'
import hashlib, http.client, sys
conn = http.client.HTTPConnection("localhost", 8080, timeout=20)
conn.request("POST", "/export")
response = conn.getresponse()
data = response.read()
assert response.status == int(sys.argv[1]), response.status
assert b"canary" not in data and b"synthetic-" not in data
if response.status == 200:
    assert data.startswith(b"age-encryption.org/v1")
    assert len(data) == int(response.getheader("X-Archive-Size"))
    assert hashlib.sha256(data).hexdigest() == response.getheader("X-Archive-SHA256")
    sys.stdout.buffer.write(data)
else:
    assert b"age-encryption" not in data
PY
  [[ -z "$(docker logs "$exporter" 2>&1)" ]] || fail 'unexpected exporter logs'
}

file_evidence() {
  docker exec -i "$1" psql -XqAt -U postgres -v ON_ERROR_STOP=1 <<'SQL'
set timezone = 'UTC';
select json_agg(v order by f.ready_at)
from public.client_files f
left join private.file_backup_versions v
  on v.organization_id = f.organization_id and v.file_role = 'client-file'
  and v.source_id = f.id::text and v.revision = 1 and v.path = f.storage_path
  and v.sha256 = f.sha256 and v.size_bytes = f.size_bytes
where f.organization_id = '10000000-0000-4000-8000-000000000001' and f.ready_at is not null;
SQL
}
files() {
  (cd ../backup && node --import tsx ../database-backup/test/files.mjs "$work" "$@")
}

register_uploads="insert into private.file_backup_versions
  (organization_id, file_role, source_id, revision, path, sha256, size_bytes, committed_at)
  select organization_id, 'client-file', id::text, 1, storage_path, sha256, size_bytes,
    ready_at + interval '123456 microseconds'
  from public.client_files where ready_at is not null
    and exists (select from private.file_backup_deployment)
  on conflict do nothing"
publish_uploads() {
  "${sql[@]}" -1 -c 'copy public.client_files
    (id, organization_id, client_id, sha256, size_bytes, ready_at) from stdin with (format csv)' \
    -c "$register_uploads"
}
files seed > "$work/uploads.csv"
head -n 3 "$work/uploads.csv" | publish_uploads
[[ "$("${sql[@]}" -Atc 'select count(*) from private.file_backup_deployment')" == 1 ]] || fail 'source recording is disabled'
start_exporter
request 200 > "$work/data.age"
tail -n 1 "$work/uploads.csv" | publish_uploads
file_evidence "$source_id" | files archive
cp "$work/original.json" "$work/sealed.json"
"${sql[@]}" -c 'revoke select on public.signed_sheets from database_export'
request 500
"${sql[@]}" -c 'grant select on public.signed_sheets to database_export'
"${sql[@]}" -c 'revoke select on export_auth.users from database_export'
request 500
"${sql[@]}" -c 'grant select on export_auth.users to database_export'
"${sql[@]}" -c 'alter table auth.users add column extra text'
request 500
docker rm -fv "$exporter" >/dev/null
EXPORT_ROOT_CA=untrusted start_exporter
request 500
docker rm -fv "$exporter" >/dev/null
AGE_RECIPIENT=age1$(printf '%058d' 0) start_exporter
request 500
docker rm -fv "$exporter" >/dev/null
remove_database "$source_id"
exporter=
source_id=

restore() {
  bash restore.sh "$1" "$2" "$work/roles.sql" "$work/schema.dump"
}
docker run --rm --network none "$image" age-keygen > "$work/wrong" 2>/dev/null
head -c "$(( $(wc -c < "$work/data.age") - 1 ))" "$work/data.age" > "$work/truncated.age"
expect_failure() {
  if target=$(restore "$1" "$2" 2>"$work/error"); then fail 'restore unexpectedly succeeded'; fi
  [[ "$(tail -1 "$work/error")" == "Recovery failed during $3" ]] || fail 'unexpected restore failure stage'
}
expect_failure "$work/data.age" "$work/wrong" 'decrypt archive'
expect_failure "$work/truncated.age" "$work/key" 'decrypt archive'
mv "$work/roles.sql" "$work/authenticated.sql"
touch "$work/roles.sql"
expect_failure "$work/data.age" "$work/key" 'create schema'
mv "$work/authenticated.sql" "$work/roles.sql"

echo 'insert into private.file_backup_deployment values (true);' |
  age --encrypt -r "$AGE_RECIPIENT" > "$work/unsafe.age"
expect_failure "$work/unsafe.age" "$work/key" 'verify disabled recording'

TIMEFORMAT='Isolated database and file recovery %3R seconds. Detection and operator delay unmeasured.'
time {
  target=$(restore "$work/data.age" "$work/key")
  [[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$target")" == none ]] || fail 'restore target is not isolated'
  actual=$(docker exec -i "$target" psql -XqAt -U postgres -v ON_ERROR_STOP=1 <<'SQL'
select email, encrypted_password, provider, secret, extra is null, normalized=email from auth.users u
join auth.identities i on i.user_id=u.id join auth.mfa_factors f on f.user_id=u.id;
select count(*) from (table auth.sessions union all table auth.refresh_tokens union all table storage.objects) t;
select version from supabase_migrations.schema_migrations;
select id from private.records;
select count(*) from private.file_backup_deployment;
select count(*) from private.file_backup_snapshots;
select count(*) from private.file_backup_snapshot_items;
select has_table_privilege('authenticated', 'private.file_backup_versions', 'select');
select sheet_id from audit.events;
select nextval('public.signed_sheets_id_seq');
select count(*) from pg_roles where rolname='database_export';
select count(*) from pg_constraint where contype='f' and convalidated
  and conrelid in ('public.signed_sheets'::regclass, 'audit.events'::regclass);
set role authenticated;
set app.organization_id='10000000-0000-4000-8000-000000000001';
select digest from public.signed_sheets;
select count(*) from public.client_files;
set app.organization_id='20000000-0000-4000-8000-000000000002';
select digest from public.signed_sheets;
select count(*) from public.client_files;
SQL
  )
  [[ "$actual" == $'canary@example.invalid|synthetic-hash|email|synthetic-factor|t|t\n0\n20261216\n42\n0\n0\n0\nf\n1\n3\n0\n2\nsheet-a\n3\nsheet-b\n0' ]] || fail 'restored data or access checks differ'
  file_evidence "$target" > "$work/restored.json"
  files recover < "$work/restored.json"
}
files faults < "$work/restored.json"

sql=(docker exec -i "$target" psql -Xq -U postgres -v ON_ERROR_STOP=1)
read -r changed deleted < "$work/withhold"
"${sql[@]}" -1 -v changed="$changed" -v deleted="$deleted" -f - <<'SQL'
delete from public.client_files where id in (:'changed', :'deleted');
do $$
begin
  if exists (select from private.file_backup_deployment)
    or (select count(*) from public.client_files) <> 1
    or (select count(*) from private.file_backup_versions) <> 3 then
    raise exception 'Unexpected recovery scope';
  end if;
  delete from private.file_backup_versions where file_role = 'client-file'
    and organization_id = '10000000-0000-4000-8000-000000000001';
  if exists (select from private.file_backup_versions) then
    raise exception 'Old ledger entries remain';
  end if;
end;
$$;
SQL
"${sql[@]}" -c 'insert into private.file_backup_deployment values (true)'
"${sql[@]}" -c "$register_uploads"
[[ "$("${sql[@]}" -Atc 'select count(*) from private.file_backup_versions')" == 1 ]] || fail 'survivor not registered'
files new | publish_uploads
file_evidence "$target" | files backup

"${sql[@]}" -c 'create role database_export login bypassrls'
"${sql[@]}" < export-access.sql
docker exec -i -e PGUSER=database_export -e PGDATABASE=postgres "$target" \
  psql -XqAt -v ON_ERROR_STOP=1 -f - < container/export.sql |
  age --encrypt -r "$AGE_RECIPIENT" > "$work/fresh.age"
remove_database "$target"
target=
target=$(restore "$work/fresh.age" "$work/key")
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$target")" == none ]] || fail 'second restore target is not isolated'
actual=$(docker exec "$target" psql -XqAt -U postgres -v ON_ERROR_STOP=1 -c '
  select count(*) from public.client_files;
  select count(*) from private.file_backup_versions;
  select count(*) from private.file_backup_deployment;')
[[ "$actual" == $'2\n2\n0' ]] || fail 'unexpected second restore inventory'
file_evidence "$target" | files restore-again
cmp "$work/sealed.json" "$work/original.json" || fail 'original generation changed'
remove_database "$target"
target=
echo 'Encrypted export, isolated restore, access policies and failure checks passed.'
