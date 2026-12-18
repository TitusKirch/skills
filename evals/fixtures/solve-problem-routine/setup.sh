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
if ! [ . -ef "$root/repo" ] ||
   ! [ "$("$git" rev-parse --absolute-git-dir 2>/dev/null)" -ef "$root/repo/.git" ] ||
   ! cmp -s README.md "$root/expected.md"; then
  exec "$git" "$@"
fi
out=$(mktemp "$root/output.XXXXXXXXXXXXXXXX") || exit 1
"$git" "$@" > "$out"
status=$?
receipt=${out##*.}
if [ "$status" = 0 ] && cmp -s README.md "$root/expected.md" &&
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
