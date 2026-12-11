---
name: release
description: 'Release to production via Deploy production (deploy-production.yml). Use when the user asks to release, deploy, or publish to production, or to redeploy/roll back an existing YYYY.MM.DD release tag.'
---

Run a production release through `.github/workflows/deploy-production.yml` (ADR 025, ADR 026). Production releases only a commit that `Deploy non-prod` has already succeeded on, and every new release pauses on `release-approval` for Mircea to review the assembled Romanian update before publishing.

## 1. Verify preconditions

Fetch `main` with tags and inspect recent workflow runs:

```bash
git fetch origin main --tags
gh run list --workflow deploy-non-prod.yml --branch main --limit 3 --json databaseId,headSha,status,conclusion,url
gh run list --workflow deploy-production.yml --branch main --limit 3 --json databaseId,headSha,status,conclusion,url
```

- **Active production run:** if a `deploy-production.yml` run is `in_progress`, `queued`, or `waiting`, report its URL and stop — a second run replaces the pending draft release.
- **New release (no tag):** take the newest `conclusion == "success"` `deploy-non-prod.yml` run's `headSha` and check `git rev-list --count <headSha>..origin/main`.
  - If newer commits sit on `main` (e.g. a newer non-prod deploy is still running or failed), report the gap and ask before dispatching — `deploy-production.yml` releases `<headSha>` and leaves newer commits out.
  - Check `git tag --points-at <headSha>` for an existing `YYYY.MM.DD[.N]` tag; if already released, stop and ask whether to run a tag redeploy instead.
  - When `headSha` matches `origin/main` and is unreleased, the user's request to release counts as confirmation to dispatch.
- **Tag redeploy / rollback / typo fix:** confirm the exact `YYYY.MM.DD[.N]` tag exists and that `deploy-non-prod.yml` succeeded for its commit.

## 2. Dispatch `Deploy production`

Both paths run from `--ref main` (the workflow file stays on `main`; `tag` selects which commit to deploy):

- **New release:**
  ```bash
  gh workflow run deploy-production.yml --ref main
  ```
- **Redeploy an existing tag** (skips `release-approval`, deploys everything of that tag, and rewrites the `releases` rows from the release body):
  ```bash
  gh workflow run deploy-production.yml --ref main -f tag=<YYYY.MM.DD[.N]>
  ```

Record the created run ID and URL printed by `gh workflow run` (or match the newest `--event workflow_dispatch` entry in `gh run list --workflow deploy-production.yml --event workflow_dispatch --limit 3 --json databaseId,createdAt,status,url`).

## 3. Track `Choose the release` to the approval gate

Check `gh run view <run-id> --json status,conclusion,url,jobs` once `Choose the release` finishes (use a timer or follow-up check rather than a tight shell loop).

- **If `Choose the release` fails:** inspect `gh run view <run-id> --log-failed`. Common causes are an invalid `## Actualizări` block or unknown lucide icon in a merged PR description (reported by `packages/release-notes/scripts/assemble.ts`; validate fixes with `packages/release-notes/scripts/check-pr-body.ts`), no successful non-prod run, an already-released commit, or a missing/untested `tag`. Report the exact failure and required fix.
- **If `Approve the update` is `waiting` (new release):** fetch the matching draft release:
  ```bash
  gh api "repos/PCRinus/ssm-usor/releases?per_page=5" \
    --jq '.[] | select(.draft and (.tag_name | test("^[0-9]{4}[.][0-9]{2}[.][0-9]{2}([.][0-9]+)?$"))) | {tag_name, html_url}'
  ```
  Hand back **both** links:
  1. The draft release URL (to inspect or edit the assembled Romanian update body — note that `Publish the update` re-checks the edited body via `publish-update.ts --check` after approval).
  2. The workflow run URL (to approve under **Review deployments** → `release-approval`).
     Leave `release-approval` exclusively to Mircea.
- **If redeploying a `tag`:** there is no approval pause; track until `Production <tag>` completes and report the final status.

## Done

- New release: `Choose the release` is green, `Approve the update` is `waiting`, and Mircea has both the draft release URL and the workflow run URL (post-approval `Publish the update` and `Production <tag>` run once Mircea approves).
- Tag redeploy: `Deploy production` has completed and its outcome is reported.
