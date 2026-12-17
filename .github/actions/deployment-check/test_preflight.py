import json
import os
import tomllib
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import preflight


CATALOG = {"ready": True, "ledger": True, "has_jobs": True}
VERSIONS = [f"2026121709{i:02d}00" for i in range(1, 33) if i not in (24, 26, 27, 28)] + ["20261217091501"]
COMPLETE = {"disabled": True, "applied": VERSIONS, "removal_ready": True}


def sql_result(row):
    return Mock(status=200, read=lambda: json.dumps([row]).encode())


def maintenance():
    response = Mock(status=503)
    response.getheader.return_value = "file-publication"
    return response


class Deployment(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, clear=True))
        self.connection = self.enterContext(patch.object(preflight, "HTTPSConnection"))
        self.configure("non-prod")

    def configure(self, environment):
        remote = tomllib.loads(Path("supabase/config.toml").read_text())["remotes"][environment]
        project = remote["project_id"]
        os.environ.update(
            ENVIRONMENT=environment,
            SUPABASE_PROJECT_ID=project,
            SUPABASE_URL=f"https://{project}.supabase.co",
            SUPABASE_ACCESS_TOKEN="test",
            DEPLOY_API="true",
        )

    def run_check(self, stage, *responses):
        self.connection.return_value.getresponse.side_effect = responses
        preflight.check(stage)

    def test_first_deployment(self):
        for environment, host in [
            ("non-prod", "api.non-prod.ssmusor.ro"),
            ("production", "api.ssmusor.ro"),
        ]:
            with self.subTest(environment=environment):
                self.configure(environment)
                self.run_check(
                    "migrate", sql_result(dict(CATALOG, ledger=False)),
                    maintenance(), sql_result({"idle": True}), sql_result({"drained": True}),
                )
                self.connection.assert_any_call(host, timeout=15)
                for call in self.connection.return_value.request.call_args_list:
                    if call.args[0] == "POST":
                        self.assertTrue(call.args[1].endswith("/database/query/read-only"))
                        self.assertEqual(list(json.loads(call.args[2])), ["query"])
                    else:
                        self.assertEqual(call.args, ("GET", "/health"))

    def test_wiped_database_still_requires_maintenance(self):
        empty = sql_result(dict(CATALOG, ledger=False, has_jobs=False))
        with self.assertRaisesRegex(SystemExit, "maintenance"):
            self.run_check("migrate", empty, Mock(status=200))
        self.run_check("migrate", empty, maintenance(), sql_result({"idle": True}))

    def test_unknown_history_blocks_api(self):
        with self.assertRaisesRegex(SystemExit, "history"):
            self.run_check("api", sql_result(dict(COMPLETE, applied=None)))

    def test_ordinary_deployments_need_no_pause(self):
        self.configure("production")
        os.environ.update(SUPABASE_URL="https://auth.ssmusor.ro", DEPLOY_API="false")
        self.run_check("migrate", sql_result(CATALOG), sql_result(COMPLETE))
        self.run_check("api", sql_result(COMPLETE))

    def test_a_missing_middle_migration_requires_a_pause_and_blocks_api(self):
        partial = sql_result(dict(COMPLETE, applied=[v for v in VERSIONS if v != "20261217090800"]))
        with self.assertRaisesRegex(SystemExit, "maintenance"):
            self.run_check("migrate", sql_result(CATALOG), partial, Mock(status=200))
        with self.assertRaisesRegex(SystemExit, "complete"):
            self.run_check("api", partial)
        self.run_check(
            "migrate", sql_result(CATALOG), partial, maintenance(),
            sql_result({"idle": True}), sql_result({"drained": True}),
        )

    def test_missing_final_delivery_migration_blocks_api(self):
        partial = dict(COMPLETE, applied=[v for v in VERSIONS if v != "20261217093200"])
        with self.assertRaisesRegex(SystemExit, "complete"):
            self.run_check("api", sql_result(partial))

    def test_old_cleanup_schema_blocks_an_apparently_complete_release(self):
        old = sql_result(dict(COMPLETE, removal_ready=False))
        for stage in ("api", "migrate"):
            with self.assertRaisesRegex(SystemExit, "removal"):
                self.run_check(stage, *([sql_result(CATALOG)] if stage == "migrate" else []), old)

    def test_old_cleanup_schema_blocks_a_partial_retry_before_maintenance(self):
        old = dict(COMPLETE, applied=[v for v in VERSIONS if v < "20261217093200"], removal_ready=False)
        with self.assertRaisesRegex(SystemExit, "removal"):
            self.run_check("migrate", sql_result(CATALOG), sql_result(old), Mock(status=200))

    def test_signing_release_can_enter_maintenance_before_cleanup_exists(self):
        signing = dict(COMPLETE, applied=VERSIONS[:3], removal_ready=None)
        self.run_check(
            "migrate", sql_result(CATALOG), sql_result(signing), maintenance(),
            sql_result({"idle": True}), sql_result({"drained": True}),
        )

    def test_cutover_refusals(self):
        first = sql_result(dict(CATALOG, ledger=False))
        for reason, responses in [
            ("Storage", [sql_result(dict(CATALOG, ready=False))]),
            ("HTTP 403", [Mock(status=403)]),
            ("maintenance", [first, Mock(status=503)]),
            ("writers", [first, maintenance(), sql_result({"idle": False})]),
            ("imports", [first, maintenance(), sql_result({"idle": True}), sql_result({"drained": False})]),
        ]:
            with self.subTest(reason=reason), self.assertRaisesRegex(SystemExit, reason):
                self.run_check("migrate", *responses)
        os.environ["DEPLOY_API"] = "false"
        with self.assertRaisesRegex(SystemExit, "matching API"):
            self.run_check("migrate", first)

    def test_active_recording_blocks_both_jobs(self):
        for environment in ["production", "non-prod"]:
            self.configure(environment)
            active = sql_result(dict(COMPLETE, disabled=False))
            with self.assertRaisesRegex(SystemExit, "Recording"):
                self.run_check("migrate", sql_result(CATALOG), active)
            with self.assertRaisesRegex(SystemExit, "Recording"):
                self.run_check("api", active)

    def test_incomplete_release_blocks_both_jobs_before_network(self):
        for stage in ("migrate", "api"):
            with patch.object(Path, "glob", return_value=[]), self.assertRaisesRegex(SystemExit, "release"):
                self.run_check(stage)
            self.connection.assert_not_called()

    def test_wrong_project_fails_before_network(self):
        for key in ["SUPABASE_PROJECT_ID", "SUPABASE_URL"]:
            with patch.dict(os.environ, {key: "wrong"}), self.assertRaisesRegex(SystemExit, "project"):
                self.run_check("migrate")
            self.connection.assert_not_called()
