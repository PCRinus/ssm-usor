---
name: release
description: 'Release to production via Deploy production (deploy-production.yml). Use when the user asks to release, deploy, or publish to production, or to redeploy/roll back an existing YYYY.MM.DD release tag.'
---

Run a production release through `.github/workflows/deploy-production.yml` (ADR 025, ADR 026). Production only ever releases a commit that `Deploy non-prod` has already succeeded on, and every new release pauses on the `release-approval` environment for Mircea to review the assembled Romanian update before publishing.

## 1. Verify preconditions

Check `Deploy non-prod`, active `Deploy production` runs, and `origin/main`:

```bash
git fetch origin main
gh run list --workflow deploy-non-prod.yml --branch main --limit 3 --json databaseId,headSha,status,conclusion,url
gh run list --workflow deploy-production.yml --branch main --limit 3 --json databaseId,headSha,status,conclusion,url
```

- **Active production run:** if a `deploy-production.yml` run is already `in_progress`, `queued`, or `waiting`, report its URL and stop — starting a second run replaces the pending draft release.
- **New release (no tag):** take the newest `conclusion == "success"` `deploy-non-prod.yml` run's `headSha`. Check `git rev-list --count <headSha>..origin/main`.
  - If newer commits sit on `main` (e.g. a newer non-prod deploy is still running or failed), report the gap and ask before dispatching — `deploy-production.yml` releases `<headSha>` and leaves newer commits out.
  - Check `git tag --points-at <headSha>` for an existing `YYYY.MM.DD[.N]` tag; if already released, stop and ask whether the user wants a tag redeploy instead.
- **Tag redeploy / rollback / typo fix:** confirm the exact `YYYY.MM.DD[.N]` tag exists and that `deploy-non-prod.yml` succeeded for its commit.

## 2. Dispatch `Deploy production`

- **New release:**
  ```bash
  gh workflow run deploy-production.yml --ref main
  ```
- **Redeploy an existing tag** (deploys everything of that tag and rewrites its update from the release body):
  ```bash
  gh workflow run deploy-production.yml --ref main -f tag=<YYYY.MM.DD[.N]>
  ```

Record the new run ID and URL from `gh run list --workflow deploy-production.yml --limit 1`.

## 3. Track `Choose the release` to the approval gate

Check `gh run view <run-id> --json status,conclusion,url,jobs` once `Choose the release` finishes (use a scheduled check, never a shell sleep loop).

- **If `Choose the release` fails:** read `gh run view <run-id> --log-failed`, identify the offending merged PR or broken `## Actualizări` block (ADR 026 syntax or unknown lucide icon name), and report the exact fix needed.
- **If `Approve the update` is `waiting` (new release):** fetch the draft release URL:
  ```bash
  gh api "repos/PCRinus/ssm-usor/releases?per_page=5" --jq '.[] | select(.draft) | {tag_name, html_url}'
  ```
  Hand back **both** links:
  1. The draft release URL (to inspect or edit the assembled Romanian update body).
  2. The workflow run URL (to approve under **Review deployments** → `release-approval`).
     Leave `release-approval` exclusively to Mircea.
- **If redeploying a `tag`:** there is no approval pause; track until the `Production <tag>` job completes and report the final status.

## Done

- New release: `Choose the release` is green, `Approve the update` is `waiting`, and Mircea has both the draft release URL and the workflow run URL.
- Tag redeploy: the `Deploy production` run has completed and its outcome is reported.
