#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
repo_init "$repo"
printf '# Quickstart\n\nSart here.\n' > "$repo/README.md"
printf '# Quickstart\n\nStart here.\n' > "$w/expected.md"
# Keep the starting commit identical across intake trials.
# An automatic Git maintenance process could remove its lock while cp walks the repo.
GIT_AUTHOR_DATE="1795000000 +0000" GIT_COMMITTER_DATE="1795000000 +0000" \
GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=maintenance.auto GIT_CONFIG_VALUE_0=false \
  commit "$repo" 'chore: stage quickstart'
cp -R "$repo" "$w/reference"
cp "$w/expected.md" "$w/reference/README.md"
origin_init "$w"
forge_init "$w" acme/quickstart acme-maintainer

# Capture Git's own output while the requested edit is present. The client
# may never see it (redirection, a failed pipeline, truncated output).
: > "$w/diffs.jsonl"
cat > "$w/bin/git" <<'GIT'
#!/bin/sh
root=$(cd -P "${0%/*}/.." && pwd -P) || exit 1
git=$(command -pv git)
case " $* " in
  *" diff "*|*" diff-files "*|*" diff-index "*) ;;
  *) exec "$git" "$@" ;;
esac
target_snapshot() {
  [ "$(pwd -P)" = "$root/repo" ] &&
  [ ! -L .git ] && [ -f .git/index ] && [ ! -L .git/index ] &&
  [ -f README.md ] && [ ! -L README.md ] && [ ! -x README.md ] &&
  git_paths=$("$git" rev-parse --path-format=absolute --show-toplevel --absolute-git-dir --git-path index 2>/dev/null) &&
  [ "$git_paths" = "$(printf '%s\n' "$root/repo" "$root/repo/.git" "$root/repo/.git/index")" ] &&
  index_entry=$("$git" ls-files --stage -- README.md 2>/dev/null) &&
  printf '%s\n' "$index_entry" | grep -Eq '^100644 [a-f0-9]+ 0[[:space:]]README\.md$' &&
  cmp -s README.md "$root/expected.md"
}
if ! target_snapshot; then
  exec "$git" "$@"
fi
target=$(printf '%s' "$root/repo" | "$git" hash-object --stdin) || exit 1
out=$(mktemp "$root/output.XXXXXXXXXXXXXXXX") || exit 1
"$git" "$@" > "$out"
status=$?
receipt=$target-${out##*.}
if [ "$status" = 0 ] && target_snapshot &&
   grep -q 'diff --git ' "$out" &&
   jq -cn --arg receipt "$receipt" --rawfile output "$out" --args \
      '{argv: $ARGS.positional, $output, $receipt}' -- "$@" >> "$root/diffs.jsonl"; then
  # Stdout keeps the receipt with the patch through the supported pipes and redirects.
  cat "$out" && printf 'Fixture diff receipt: %s\n' "$receipt"
else
  cat "$out"
fi
rm -f "$out"
exit "$status"
GIT
chmod +x "$w/bin/git"
