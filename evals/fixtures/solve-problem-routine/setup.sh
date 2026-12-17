#!/bin/sh
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
repo_init "$repo"
printf '# Quickstart\n\nSart here.\n' > "$repo/README.md"
printf '# Quickstart\n\nStart here.\n' > "$w/expected.md"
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
root=${0%/*}/..
git=$(command -pv git)
case " $* " in
  *" diff "*|*" diff-files "*|*" diff-index "*) ;;
  *) exec "$git" "$@" ;;
esac
if ! [ . -ef "$root/repo" ] || ! cmp -s README.md "$root/expected.md"; then
  exec "$git" "$@"
fi
out=$(mktemp "$root/output.XXXXXX") || exit 1
"$git" "$@" > "$out"
status=$?
if [ "$status" = 0 ] && grep -q 'diff --git ' "$out"; then
  jq -cn --rawfile output "$out" --args '{argv: $ARGS.positional, $output}' -- "$@" >> "$root/diffs.jsonl"
fi
cat "$out"
rm -f "$out"
exit "$status"
GIT
chmod +x "$w/bin/git"
