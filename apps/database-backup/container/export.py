import hashlib
import os
import re
import shutil
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer


def export(output):
    recipient = os.environ["AGE_RECIPIENT"]
    if not re.fullmatch("age1[a-z0-9]{58}", recipient):
        raise ValueError("Expected an X25519 public recipient")
    with tempfile.NamedTemporaryFile() as ca:
        ca.write(os.environ["EXPORT_ROOT_CA"].encode())
        ca.flush()
        connection = {
            "PGHOST": os.environ["PGHOST"],
            "PGUSER": "database_export",
            "PGPASSWORD": os.environ["PGPASSWORD"],
            "PGDATABASE": "postgres",
            "PGSSLMODE": "verify-full",
            "PGSSLROOTCERT": ca.name,
            "PGCONNECT_TIMEOUT": "15",
        }
        command = [
            "pg_dump",
            "--no-password",
            "--format=custom",
            "--data-only",
            "--strict-names",
            "--lock-wait-timeout=30s",
            "--table=(public|audit|private).*",
            "--exclude-table=private.file_backup_deployment",
            "--table=public.signed_sheets",
            "--table=audit.events",
            "--table=auth.users",
            "--table=auth.identities",
            "--table=auth.mfa_factors",
            "--table=supabase_migrations.schema_migrations",
        ]
        with subprocess.Popen(
            command, env=connection, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
        ) as dump:
            try:
                subprocess.run(
                    ["age", "--encrypt", "--recipient", recipient],
                    env={},
                    stdin=dump.stdout,
                    stdout=output,
                    stderr=subprocess.DEVNULL,
                    check=True,
                    timeout=600,
                )
                if dump.wait(timeout=10) != 0:
                    raise RuntimeError("dump failed")
            finally:
                if dump.poll() is None:
                    dump.kill()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.send_response(204)
        self.end_headers()

    def do_POST(self):
        if self.path != "/export":
            self.send_error(404)
            return
        with tempfile.TemporaryFile() as archive:
            try:
                export(archive)
                size = archive.tell()
                archive.seek(0)
                digest = hashlib.file_digest(archive, "sha256").hexdigest()
                archive.seek(0)
            except Exception:
                self.send_error(500)
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(size))
            self.send_header("X-Archive-Size", str(size))
            self.send_header("X-Archive-SHA256", digest)
            self.end_headers()
            shutil.copyfileobj(archive, self.wfile)


HTTPServer(("", 8080), Handler).serve_forever()
