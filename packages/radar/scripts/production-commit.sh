#!/usr/bin/env bash
set -euo pipefail

# The workflow run's head is main even on a rollback. Only the deployment job names the
# tag it actually shipped. Publication alone precedes the database, app and privacy notice.
repo=repos/PCRinus/ssm-usor
run=$(gh api "$repo/actions/workflows/deploy-production.yml/runs?branch=main&per_page=1" \
  --jq '.workflow_runs[0] | select(.status == "completed") | .id // empty')
if [[ ! "$run" =~ ^[0-9]+$ ]]; then
  echo 'The latest production run is missing or still in progress. Cannot select an importer.' >&2
  exit 1
fi
# deploy-production.yml starts record-production only after the deployment succeeds.
# Recording can itself fail after a rollback. Falling back to an older run would undo the pin.
tag=$(gh api "$repo/actions/runs/$run/jobs?per_page=100" \
  --jq 'select(any(.jobs[]; .name == "Record the update in production" and
          (.conclusion == "success" or .conclusion == "failure"))) |
        first(.jobs[].name | capture("^Production (?<tag>[0-9.]+) /").tag) // empty')
if [[ ! "$tag" =~ ^[0-9]{4}\.[0-9]{2}\.[0-9]{2}(\.[0-9]+)?$ ]]; then
  echo "Cannot confirm a deployed release in production run $run. Refusing to import." >&2
  exit 1
fi
sha=$(gh api "$repo/commits/refs/tags/$tag" --jq .sha)
if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Cannot resolve release $tag to a commit." >&2
  exit 1
fi
echo "$sha"
