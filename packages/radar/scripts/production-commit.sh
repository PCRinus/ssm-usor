#!/usr/bin/env bash
set -euo pipefail

# The workflow run's head is main even on a rollback. Only the deployment job names the
# tag it actually shipped. Publication alone precedes the database, app and privacy notice.
repo=repos/PCRinus/ssm-usor
run=$(gh api "$repo/actions/workflows/deploy-production.yml/runs?branch=main&status=success&per_page=1" \
  --jq '.workflow_runs[0].id // empty')
if [[ ! "$run" =~ ^[0-9]+$ ]]; then
  echo 'No successful production deployment found.' >&2
  exit 1
fi
tag=$(gh api "$repo/actions/runs/$run/jobs?per_page=100" \
  --jq 'first(.jobs[].name | capture("^Production (?<tag>[0-9.]+) /").tag) // empty')
if [[ ! "$tag" =~ ^[0-9]{4}\.[0-9]{2}\.[0-9]{2}(\.[0-9]+)?$ ]]; then
  echo "No production release tag found in run $run." >&2
  exit 1
fi
sha=$(gh api "$repo/commits/refs/tags/$tag" --jq .sha)
if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Cannot resolve release $tag to a commit." >&2
  exit 1
fi
echo "$sha"
