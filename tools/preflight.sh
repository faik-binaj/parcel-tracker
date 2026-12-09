#!/usr/bin/env bash
# Preflight check: verifies the toolchain needed to build/run the parcel tracker.
# Nx installs the JS deps; these native tools must exist on the machine.
# Run via:  npm run preflight   (or)   nx run api:preflight
set -uo pipefail

ok=0
fail=0

# check <name> <command...> -- version-printing invocation; non-zero => missing
check() {
  local name="$1"; shift
  local hint="$1"; shift
  if "$@" >/dev/null 2>&1; then
    printf "  \033[32m✓\033[0m %-16s %s\n" "$name" "$("$@" 2>&1 | head -n1)"
    ok=$((ok + 1))
  else
    printf "  \033[31m✗\033[0m %-16s MISSING — %s\n" "$name" "$hint"
    fail=$((fail + 1))
  fi
}

echo "Preflight — required toolchain"
check "node"          "install Node 20+ (https://nodejs.org)"          node --version
check "npm"           "ships with Node"                                 npm --version
check "go"            "install Go 1.24+ (https://go.dev/dl)"            go version
check "golangci-lint" "brew install golangci-lint"                     golangci-lint --version
check "docker"        "install Docker Desktop"                         docker --version
check "docker compose" "comes with Docker Desktop"                     docker compose version

echo
if [ "$fail" -gt 0 ]; then
  printf "\033[31m%d missing.\033[0m %d present. Install the missing tools above, then re-run.\n" "$fail" "$ok"
  exit 1
fi
printf "\033[32mAll %d tools present.\033[0m\n" "$ok"
