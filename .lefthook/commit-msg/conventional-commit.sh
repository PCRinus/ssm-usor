#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

if [[ -f "$(dirname "$1")/MERGE_HEAD" ]]; then
  exit 0
fi

types='feat|fix|refactor|test|docs|chore|ci|perf|style|build|copy|revert'
scope='[a-z0-9]+(-[a-z0-9]+)*'
prefix="^($types)(\\($scope(, ?$scope)*\\))?!?: [^[:space:]]"

message=$(git stripspace < "$1")
subject=${message%%$'\n'*}
if [[ ! "$subject" =~ $prefix || "$subject" == *. ]]; then
  cat >&2 <<MESSAGE
Use "type(scope): description" or "type: description" without a trailing period.
Use lowercase words separated by hyphens in each scope.
Allowed types: ${types//|/, }
Example: fix(import): keep internal chapters when splitting instructions
MESSAGE
  exit 1
fi
