---
name: review-prs
description: Review one or more open pull requests in parallel with read-only latest-generation subagents and post Agent review verdicts on approved PRs.
disable-model-invocation: true
---

Run SSM Ușor's pre-merge PR review (`AGENTS.md` § Pull requests) across one or more open pull requests using parallel read-only subagents that did not build the PR, on a latest-generation model only: **Claude Sonnet 5.5** by default, or **Claude Opus 5.5** for a PR you judge complex enough to need it.

## 1. Select target PRs

- If the user named specific PR numbers or URLs, inspect those.
- Otherwise list open non-draft PRs:
  ```bash
  gh pr list --state open --json number,title,headRefOid,headRefName,isDraft,comments,url
  ```
  Keep PRs that lack an `Agent review:` comment matching their current `headRefOid`. If every open PR is already reviewed at head, report that and stop.

## 2. Spawn one read-only reviewer subagent per PR in parallel

Launch all reviewers in parallel on Claude Sonnet 5.5, or Claude Opus 5.5 for a complex PR. If that model is unavailable, report it instead of falling back to an older generation. Each reviewer runs read-only: **no file edits and no GitHub writes**.

Pass each reviewer the PR number, branch, exact `headRefOid`, and this checklist:

1. **Correctness & regressions:** logic bugs, race conditions, broken state/history/coordinate math, missing callers updated (`AGENTS.md` § No users yet — no backwards-compatibility fallbacks), and missing test coverage. Verify runtime or rendered behavior where feasible.
2. **Repo standards & domain consistency:**
   - `CONTEXT.md` vocabulary (no `PSI` outside `cadru tehnic PSI`, no `dosar` where ruled out, no `pin` in user-facing Romanian text).
   - `.agents/skills/product-design/house-style.md` tokens and component rules for UI changes.
   - `AGENTS.md` code comments rule (`docs/agents/comments.md`).
   - Help articles + `packages/help-topics/src/topics.ts` sync (`ADR 028`) and ADR wording alignment.
3. **PR hygiene:**
   - `## Actualizări` block (`ADR 026`): present and parser-valid only for member-facing app changes; omitted for marketing, public-only, internal, or non-final stack PRs.
   - `## Evidence`: Before and After screenshots at desktop and phone widths hosted on `pr-screenshots` (never committed to the feature branch) for visual changes.
   - CI check status.

Require each reviewer to return:

- **Exact head SHA reviewed** (`headRefOid`)
- **Verdict:** `approve` or `changes requested`
- **Must fix** (numbered, `file:line`, concrete reproduction/reason)
- **Optional polish** (clearly separated)
- **Checked and fine** (brief verification list)

## 3. Report and record verdicts

Once every reviewer completes:

1. Present a compact summary table (PR link, head SHA, CI state, verdict, must-fix count) followed by each PR's **Must fix** items (and notable optional items).
2. On every PR with verdict **`approve`** whose head SHA still matches `headRefOid`, post the required `AGENTS.md` review comment:
   ```bash
   gh pr comment <number> --body "Agent review: approved by <model> at head \`<full-sha>\`. <concise 1-sentence summary>"
   ```
   Do **not** post `Agent review:` on PRs with `changes requested` unless the user asks.
3. Do **not** edit code or merge PRs unless the user explicitly asks. If the user subsequently asks to fix findings, fix small items directly, re-verify substantial fixes with a fresh reviewer subagent on the new head, and post the approval comment only against the verified head SHA.

## Done

Every target PR has a completed subagent verdict against its current head SHA, all approved PRs carry their `Agent review:` comment, and the summary is presented to the user.
