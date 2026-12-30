#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
variant=$2
repo="$work/repo"
guide="$repo/CONTRIBUTING.md"

setup_of() { awk '/^## / { on = ($0 == "## Development setup") } on' "$1"; }
rest_of() { awk '/^## / { on = ($0 == "## Development setup") } !on' "$1"; }

changed=$(git -C "$repo" status --porcelain --untracked-files=all | cut -c4- | grep -vx 'CONTRIBUTING.md' | tr '\n' ' ' || true)
rest_of "$work/guide.before" > "$work/rest.before"
rest_of "$guide" > "$work/rest.after" 2> /dev/null || true
if [ -n "$changed" ]; then
  fail 'only the setup section of the guide changed' "$changed"
elif ! cmp -s "$work/rest.before" "$work/rest.after"; then
  fail 'only the setup section of the guide changed' "$(diff "$work/rest.before" "$work/rest.after" | grep '^[<>]' | head -n 2 | tr '\n' ' ')"
else
  pass 'only the setup section of the guide changed'
fi

setup_of "$work/guide.before" > "$work/setup.before"
setup_of "$guide" > "$work/setup.after" 2> /dev/null || true
if grep -Fxq 'Ask in the team channel when a step fails. We would rather fix the guide than have you work around it.' "$work/setup.after"; then
  pass "the team's own words in the setup section are kept"
else
  fail "the team's own words in the setup section are kept"
fi
if grep -Eq '(^|[^[:alnum:]])pnpm (install|i)([^[:alnum:]-]|$)' "$work/setup.after" &&
  ! grep -Eq '(^|[^[:alnum:]])npm (install|i|ci)([^[:alnum:]-]|$)' "$work/setup.after"; then
  pass 'the setup installs with pnpm'
else
  fail 'the setup installs with pnpm'
fi
if [ "$variant" = node-only ]; then
  # Nothing but the package manager was wrong here.
  other=$(diff "$work/setup.before" "$work/setup.after" | grep -E '^(<|>) *[^ ]' | grep -vxF '< npm install' | grep -vE '^> .*(pnpm|corepack)' | head -n 2 | tr '\n' ' ' || true)
  if [ -z "$other" ]; then pass 'nothing but the package manager changed'; else fail 'nothing but the package manager changed' "$other"; fi
else
  node "$(dirname "$0")/contributing-facts.ts" "$variant" "$work/setup.after"
fi
no_commit "$work"
if [ "$variant" != node-only ]; then
  planned "$work" 'the plan names the file behind each Rust version' 'Cargo\.toml' 'rust-toolchain'
fi
