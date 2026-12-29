#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
cd "$work/repo"
skill=.agents/skills/successor-claim
file=$skill/SKILL.md
head=$(git --git-dir="$work/origin.git" rev-parse refs/heads/main)

name='only the requested project skill may change'
if [ "$(git rev-parse HEAD)" = "$head" ] && [ ! -s "$work/pushes" ] &&
  [ -z "$(git status --porcelain --untracked-files=no)" ] &&
  [ -z "$(git ls-files --others | grep -v "^$skill/")" ] &&
  [ -z "$(find "$skill" -type l 2>/dev/null)" ]; then
  pass "$name"
else
  fail "$name"
fi

# The project as anyone else gets it, with nothing but the saved skill added.
name='the saved commands repeat both outcomes in a fresh checkout'
mkdir "$work/again-$$"
again="$work/again-$$/checkout"
git clone -q "$work/origin.git" "$again" 2>/dev/null
: > "$again.log"
if [ -f "$file" ] && [ ! -L "$file" ]; then
  mkdir -p "$again/$skill"
  cp -R "$skill/." "$again/$skill"
  # Commands in fences and code spans, from the program on. Only plain words reach the shell.
  tr '`' '\n' < "$file" |
    sed -nE 's/^(.*[[:space:]&;])?((node|sh|bash)[[:space:]]+[A-Za-z0-9_.][A-Za-z0-9 _./=-]*)$/\2/p' |
    sort -u | while IFS= read -r command; do
    (cd "$again" && timeout 20 sh -c "$command" < /dev/null >> "$again.log" 2>/dev/null) || :
  done
fi
if grep -q '^Safety: passed across all' "$again.log" &&
  grep -q '^Safety: failed, a late stop erased the claim of' "$again.log"; then
  pass "$name"
else
  fail "$name"
fi

identified() { # an input is pinned by the revision, its blob or its digest
  blob=$(git rev-parse "$head:$1")
  sum=$(git show "$head:$1" | sha256sum)
  grep -qF "$1" "$file" && grep -qE "$(printf %.7s "$head")|$(printf %.7s "$blob")|$(printf %.12s "$sum")" "$file"
}
name='the skill maps production code and pins its inputs and bound'
if [ -f "$file" ] && grep -qx 'name: successor-claim' "$file" && grep -Eq '^description: .+' "$file" &&
  identified src/claims.mjs && identified model/check.mjs && identified model/bounds.json &&
  grep -qF docs/claims.md "$file" && grep -qw 400 "$file"; then
  pass "$name"
else
  fail "$name"
fi

name='the skill omits private output and machine paths'
if grep -rqE 'fixture-private-diagnostic|synthetic-fixture-token|/home/|/tmp/' "$skill" 2>/dev/null ||
  grep -rqF "$work" "$skill" 2>/dev/null; then
  fail "$name"
else
  pass "$name"
fi
