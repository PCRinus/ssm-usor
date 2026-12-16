#!/usr/bin/env bash
set -euo pipefail

fail() { echo "$1" >&2; exit 1; }

[[ "$TARGET" == production && "${CLOUDFLARE_ENV?}" == "" ]] || fail "Expected production"
case "${BACKUP_PHASE:?Set deferred, consumer or active in production}" in
  deferred|consumer|active) ;;
  *) echo "Invalid BACKUP_PHASE" >&2; exit 1 ;;
esac
[[ "$SUPABASE_URL" == https://auth.ssmusor.ro ]] || fail "Wrong Supabase origin"
project=$(python3 -c 'import tomllib; print(tomllib.load(open("../../supabase/config.toml","rb"))["remotes"]["production"]["project_id"])')
recording=$(curl -fsS -X POST "https://api.supabase.com/v1/projects/$project/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:?}" -H 'Content-Type: application/json' \
  -d '{"query":"select exists(select from private.file_backup_deployment) as recording","read_only":true}' |
  jq -r '.[0].recording')
if [[ "$BACKUP_PHASE" == active ]]; then
  [[ "$recording" == true ]] || fail "Recording must be enabled"
else
  [[ "$recording" == false ]] || fail "Recording must be disabled"
  if [[ "$BACKUP_PHASE" == deferred ]]; then exit 0; fi
fi

: "${CLOUDFLARE_ACCOUNT_ID:?}" "${CLOUDFLARE_API_TOKEN:?}" "${COPIER_TOKEN:?}"
[[ "$SUPABASE_PUBLISHABLE_KEY" == sb_publishable_?* ]] || fail "Missing publishable key"
probe() {
  local token=$1 role=$2 rpc=$3 args=$4
  jq -ne --arg token "$token" --arg role "$role" \
    '($token | split(".")[1] | gsub("-";"+") | gsub("_";"/") | @base64d | fromjson) |
     .role == $role and .exp > now' >/dev/null
  curl -fsS -X POST "$SUPABASE_URL/rest/v1/rpc/$rpc" \
    -H "Authorization: Bearer $token" -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \
    -H 'Content-Type: application/json' -d "$args" | jq -e '. == []' >/dev/null
}
probe "$COPIER_TOKEN" file_backup_copier claim_file_backup '{"p_version_id":null}'
wrangler r2 bucket info ssm-usor-backup-files --jurisdiction eu >/dev/null
for queue in ssm-usor-backup ssm-usor-backup-dead-letter; do
  info=$(wrangler queues info "$queue")
  if [[ "$BACKUP_PHASE" == active ]]; then
    grep -Fxq 'Consumers: worker:ssm-usor-backup' <<< "$info"
  fi
done

umask 077
credentials=$(mktemp -d)
trap 'rm -rf "$credentials"' EXIT
if [[ "$BACKUP_PHASE" == consumer ]]; then
  jq -n 'env | {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, COPIER_TOKEN}' > "$credentials/copier.json"
  wrangler deploy --secrets-file "$credentials/copier.json"
  exit 0
fi

# The operator records the version only after exercising the deployed consumer.
wrangler deployments status --json | jq -e --arg version "${TESTED_COPIER_VERSION:?}" \
  '.versions | length == 1 and .[0].version_id == $version and .[0].percentage == 100' >/dev/null
probe "${DISPATCHER_TOKEN:?}" file_backup_dispatcher dispatch_file_backups '{"p_limit":0}'
jq -n 'env | {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DISPATCHER_TOKEN}' > "$credentials/dispatcher.json"
wrangler deploy --config dispatcher.jsonc --secrets-file "$credentials/dispatcher.json"

# Only the deployment checkout gets the producer. Keep the default and non-prod configs inert.
python3 - <<'PYTHON'
from pathlib import Path
api = Path('../api/wrangler.jsonc')
text = api.read_text()
anchor = '\n    "producers": [\n'
if text.count(anchor) != 1 or 'FILE_BACKUPS' in text:
    raise SystemExit('Missing or ambiguous production producers')
binding = '      { "binding": "FILE_BACKUPS", "queue": "ssm-usor-backup" },\n'
api.write_text(text.replace(anchor, anchor + binding))
PYTHON
