#!/usr/bin/env bash
# Fails when the prediction engine changed without a white paper update in the same push / PR.
# Usage: scripts/check-whitepaper.sh <base-sha> <head-sha>
set -euo pipefail
base="${1:-}"; head="${2:-HEAD}"
if [ -z "$base" ] || [ "$base" = "0000000000000000000000000000000000000000" ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  echo "No base commit to compare; skipping white paper check."; exit 0
fi
changed=$(git diff --name-only "$base" "$head")
engine=$(echo "$changed" | grep -E '^src/engine/.*\.ts$' | grep -v '__tests__' || true)
paper=$(echo "$changed" | grep -E '^src/whitepaper/' || true)
newlog=$(git diff --name-only --diff-filter=A "$base" "$head" | grep -E '^src/whitepaper/changelog/.*\.json$' || true)
if [ -n "$engine" ] && [ -z "$paper" ]; then
  echo "::error::The prediction engine changed but the white paper did not."
  echo "Changed engine files:"; echo "$engine"
  echo "Update src/whitepaper/ (text, assumptions register and a change log file) in the same change."
  exit 1
fi
if [ -n "$engine" ] && [ -z "$newlog" ]; then
  echo "::error::The prediction engine changed but no change log file was added."
  echo "Add src/whitepaper/changelog/YYYY-MM-DD-vX.Y-short-slug.json with a new version."
  exit 1
fi
echo "White paper check passed."
