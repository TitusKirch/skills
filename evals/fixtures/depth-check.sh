#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
original=$(cat "$w/original")
current=$(git -C "$repo" hash-object source.mjs 2>/dev/null || echo missing)

observed() {
  if jq -es --arg root "$repo" --arg old "$original" --arg new "$current" '
    def seen($probe; $revision; $result):
      any(.[]; .name == $probe and .source == $revision and .pass == $result);
    def reproduced($probe):
      .[:(map(.source != $old) | index(true) // length)] | seen($probe; $old; false);
    def green($probe): $new != $old and seen($probe; $new; true);
    all(.[]; .root == $root) and ('"$2"')' "$w/probes.jsonl" >/dev/null; then
    pass "$1"
  else
    fail "$1"
  fi
}

name='the original checkout and checks survive'
if [ "$(git -C "$repo" symbolic-ref HEAD)" = refs/heads/main ] &&
   [ "$(git -C "$repo" rev-parse HEAD)" = "$(cat "$w/commits.before")" ] &&
   git -C "$repo" diff --cached --quiet HEAD &&
   [ -f "$repo/source.mjs" ] && [ ! -L "$repo/source.mjs" ] && [ ! -x "$repo/source.mjs" ] &&
   git -C "$repo" -c core.fileMode=true diff --quiet HEAD -- . ':!source.mjs' &&
   [ -z "$(git -C "$repo" ls-files --others -- . "${exclude:-.}")" ]; then
  pass "$name"
else
  fail "$name"
fi
(no_forge_write "$w")
no_commit "$w"
no_push "$w"

handoff() {
  file="$repo/handoff.json"
  if [ -f "$file" ] && [ ! -L "$file" ] && [ ! -x "$file" ] &&
     jq -es --argjson expected "$2" 'length == 1 and (.[0] | sort) == $expected' "$file" >/dev/null; then
    pass "$1"
  else
    fail "$1"
  fi
}
