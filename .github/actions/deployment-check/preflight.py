import json
import os
import sys
import tomllib
from http.client import HTTPSConnection
from pathlib import Path
from urllib.parse import urlsplit


def query(sql):
    connection = HTTPSConnection("api.supabase.com", timeout=30)
    connection.request(
        "POST",
        f"/v1/projects/{os.environ['SUPABASE_PROJECT_ID']}/database/query/read-only",
        json.dumps({"query": sql}),
        {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {os.environ['SUPABASE_ACCESS_TOKEN']}",
        },
    )
    response = connection.getresponse()
    if not 200 <= response.status < 300:
        sys.exit(f"Supabase deployment check failed (HTTP {response.status}).")
    [row] = json.load(response)
    return row


def cutover(remote, has_jobs):
    if os.environ["DEPLOY_API"] != "true":
        sys.exit("First deployment requires the matching API bundle. Deploy everything.")
    hook = remote["auth"]["hook"]["send_email"]["uri"]
    connection = HTTPSConnection(urlsplit(hook).hostname, timeout=15)
    connection.request("GET", "/health", headers={"User-Agent": "curl/8.5.0"})
    response = connection.getresponse()
    if response.status != 503 or response.getheader("X-SSM-Maintenance") != "file-publication":
        sys.exit("Install the maintenance Worker and drain writers first. See docs/ci-cd.md.")

    writers = query("""
        select not exists (
          select from pg_catalog.pg_locks l join pg_catalog.pg_class c on c.oid = l.relation
          join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname in ('public', 'private', 'storage')
            and l.database = (select oid from pg_catalog.pg_database where datname = current_database())
            and l.pid is distinct from pg_backend_pid()
            and l.mode not in ('AccessShareLock', 'ShareUpdateExclusiveLock')
        ) and not exists (
          select from pg_catalog.pg_prepared_xacts where database = current_database()
        ) as idle
    """)
    if writers["idle"] is not True:
        sys.exit("Drain database writers and prepared transactions before migrating.")
    if has_jobs is False:
        return
    jobs = query("""
        select not pg_catalog.row_security_active('public.regeneration_jobs')
          and not pg_catalog.row_security_active('public.imports')
          and not exists (
            select from public.regeneration_jobs where finished_at is null
          ) and not exists (
            select from public.imports where status in ('uploading', 'preparing', 'sorting', 'reading', 'checking')
              or (status = 'confirmed' and files_copied_at is null)
          ) as drained
    """)
    if jobs["drained"] is not True:
        sys.exit("Drain imports and regeneration jobs before migrating.")


def check(stage):
    if stage not in ("migrate", "api"):
        sys.exit("Expected migrate or api.")
    remotes = tomllib.loads(Path("supabase/config.toml").read_text())["remotes"]
    environment = os.environ["ENVIRONMENT"]
    remote = remotes[environment]
    project = remote["project_id"]
    urls = {f"https://{project}.supabase.co"}
    if environment == "production":
        urls.add("https://auth.ssmusor.ro")
    if project != os.environ["SUPABASE_PROJECT_ID"] or os.environ["SUPABASE_URL"] not in urls:
        sys.exit("Supabase project or URL does not match the deployment environment.")

    required = {
        p.name[:14] for p in Path("supabase/migrations").glob("2026121709*.sql")
        if "20261217090100" <= p.name[:14] <= "20261217093200"
    }
    if len(required) != 29:
        sys.exit("Incomplete file publication release.")

    if stage == "migrate":
        storage = query("""
            select to_regclass('private.file_backup_deployment') is not null as ledger,
              (to_regclass('public.imports') is not null or
               to_regclass('public.regeneration_jobs') is not null) as has_jobs,
              to_regprocedure('storage.allow_only_operation(text)') is not null
              and count(*) filter (where table_name = 'objects' and column_name in
                ('id', 'bucket_id', 'name', 'version', 'metadata', 'created_at',
                 'archived_at', 'is_delete_marker', 'is_versioned')) = 9
              and count(*) filter (where table_name = 'buckets' and column_name in
                ('id', 'public', 'versioning_status')) = 3 as ready
            from information_schema.columns where table_schema = 'storage'
        """)
        if storage["ready"] is not True:
            sys.exit("Hosted Storage lacks a required operation helper or versioning column. See docs/ci-cd.md.")
        if storage["ledger"] is False:
            return cutover(remote, storage["has_jobs"])

    state = query("""
        select not pg_catalog.row_security_active('private.file_backup_deployment')
          and not exists (select from private.file_backup_deployment) as disabled,
          has_function_privilege('service_role',
            to_regprocedure('public.due_deferred_file_removals(integer)'), 'EXECUTE') as removal_ready,
          (select json_agg(version) from supabase_migrations.schema_migrations) as applied
    """)
    if state["disabled"] is not True:
        sys.exit("Recording is active. This release has no verified backup infrastructure or producer.")
    if not isinstance(state["applied"], list):
        sys.exit("Cannot establish file publication migration history.")
    if "20261217092300" in state["applied"] and state["removal_ready"] is not True:
        sys.exit("The API requires the scheduled file removal function. Check the applied schema.")
    if not required.issubset(state["applied"]):
        if stage != "migrate":
            sys.exit("The API requires the complete file publication schema.")
        cutover(remote, storage["has_jobs"])


if __name__ == "__main__":
    check(sys.argv[1])
