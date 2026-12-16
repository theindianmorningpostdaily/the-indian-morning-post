#!/usr/bin/env bash
# Push a fresh .last-publish marker so Cloudflare rebuilds the static site.
# Always builds the commit on the newest main and retries if another push lands
# first, so a concurrent job can never leave published articles off the site.
# Usage: trigger-rebuild.sh "<commit message>"
set -euo pipefail

main() {
  local message="$1" attempt
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

  for attempt in 1 2 3 4 5; do
    if git fetch --depth=1 origin main && git checkout -q -f -B main FETCH_HEAD; then
      date -u +"%Y-%m-%dT%H:%M:%SZ" > .last-publish
      git add .last-publish
      # --allow-empty: another job may have written the same second.
      git commit -q --allow-empty -m "$message"
      if git push origin HEAD:main; then
        echo "Triggered rebuild."
        return 0
      fi
    fi
    echo "Attempt $attempt did not go through; retrying."
    sleep $((attempt * 3))
  done
  echo "::error::Could not push the rebuild marker after 5 attempts."
  return 1
}

main "$@"
exit
