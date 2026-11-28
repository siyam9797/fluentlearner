#!/usr/bin/env bash
# Run by GitHub Actions over SSH. The deploy key in ~/.ssh/authorized_keys is
# locked to this script, so it receives only: "<commit sha> [migrations-applied]".
#
# It refuses to release new or changed SQL files until you say they are applied.
# The repository is public, so its Actions logs are too: the full deploy output
# (which can include app logs) stays on the server in ~/backups/ci-deploy.log.

# Everything is in main() so that updating this file mid-run is harmless.
main() {
  # A forced command doesn't load the login shell, so find an nvm-installed Node.
  [ -s "${HOME}/.nvm/nvm.sh" ] && . "${HOME}/.nvm/nvm.sh"
  set -euo pipefail

  local sha flag app_dir log marker base changed
  read -r sha flag <<<"${SSH_ORIGINAL_COMMAND:-$*}"
  app_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  log="${HOME}/backups/ci-deploy.log"
  marker="${HOME}/backups/deployed-commit"

  fail() { echo "✗ $*" >&2; exit 1; }

  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail "Expected a full commit sha"
  cd "$app_dir"
  mkdir -p "${HOME}/backups"
  exec 9>"${HOME}/backups/deploy.lock"
  flock -n 9 || fail "Another deploy is running"

  git fetch --quiet origin main
  git merge-base --is-ancestor "$sha" origin/main || fail "That commit is not on main"
  if [ "$sha" != "$(git rev-parse HEAD)" ] && git merge-base --is-ancestor "$sha" HEAD; then
    echo "The server already has a newer commit; nothing to do."
    return 0
  fi

  # Compare with the last successful release, so a failed one doesn't hide its migrations.
  base="$(cat "$marker" 2>/dev/null || git rev-parse HEAD)"
  changed="$(git diff --name-only --diff-filter=AM "$base" "$sha" -- 'server/database/*.sql')"
  if [ -n "$changed" ] && [ "$flag" != "migrations-applied" ]; then
    echo "$changed"
    fail "Apply the SQL above on the server, then run the CI/CD workflow by hand with 'migrations applied' ticked."
  fi

  git merge --quiet --ff-only "$sha"
  echo "Deploying ${sha:0:7}…"
  if npm run deploy >"$log" 2>&1; then
    echo "✓ Deployed ${sha:0:7}"
  else
    fail "Deploy failed. See ${log} on the server."
  fi
}

main "$@"
exit
