#!/usr/bin/env bash
# Guard rails for parallel agent work (see AGENTS.md). Runs on every pull request.
# Usage: scripts/check-agent-rules.sh <base-sha> <head-sha>
set -euo pipefail
base="${1:-}"; head="${2:-HEAD}"
if [ -z "$base" ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  echo "No base commit to compare; skipping agent rules."; exit 0
fi
changed=$(git diff --name-only "$base" "$head")
fail=0

# 1. Saved data format: a schema change must come with a storage test (migration of old data).
if echo "$changed" | grep -qE '^src/storage/schema\.ts$'; then
  if git diff "$base" "$head" -- src/storage/schema.ts | grep -qE '^[-+].*(SCHEMA_VERSION|WORKSPACE_VERSION) *='; then
    if ! echo "$changed" | grep -qE '^src/storage/.*\.test\.ts$'; then
      echo "::error::The saved-data version changed but no storage test changed. Add a migration test in src/storage/."
      fail=1
    fi
  fi
fi

# 2. Secrets never go in the repo.
if echo "$changed" | grep -qE '(^|/)\.env($|\.)|\.pem$|\.key$|credentials\.json$'; then
  echo "::error::A file that usually holds secrets was added or changed:"
  echo "$changed" | grep -E '(^|/)\.env($|\.)|\.pem$|\.key$|credentials\.json$'
  fail=1
fi

# 3. Dependencies: package.json and package-lock.json move together.
pkg=$(echo "$changed" | grep -cE '^package\.json$' || true)
lock=$(echo "$changed" | grep -cE '^package-lock\.json$' || true)
if [ "$pkg" != "$lock" ]; then
  echo "::error::package.json and package-lock.json must change together (run npm install)."
  fail=1
fi

[ "$fail" = 0 ] && echo "Agent rules passed."
exit "$fail"
