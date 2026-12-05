# Tracker — local (files)

The **local files** branch of `issue` — reached when `issue.tracker` resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The issues are **committed markdown files** in the repo — `<dir>/NNNN-slug.md`, `<dir>` being `issue.local.dir` (default `.agents/issues`), a sibling of `.agents/handoffs/` and committed for the same reason: an issue nobody can review or share is not worth filing. No service, no auth, no network. The layout, the frontmatter fields and how the work loop transitions them: `implement-issue`'s `trackers/local.md`; this section is the create/update/search half.

- **Availability** — `<dir>` exists, or this is the repo's first local issue and the create makes it. There is nothing to authenticate and nothing to be unreachable, which is the point of the tracker. Resolve it to the absolute `$store` below before touching it — never use the repo-relative value as a path.
- **Catalogs** — none. There is no label, milestone or project catalog to cache or resolve against, so `issue.labels.exclude` has nothing to exclude and a plan never lists unresolved catalog items. Labels are free text in the file's `labels` field and carry no lifecycle meaning.
- **Templates still apply.** `.github/ISSUE_TEMPLATE/` is a **repo** convention, not a GitHub feature — the same argument the Linear section makes — so the body is composed from the chosen template exactly as it would be for a forge, and only where it lands differs.
- **Update** — rewrite the file. Frontmatter fields are one line each; the body is prose. Never touch `state` or `assignee` here: those are the work loop's, and writing them from this skill hands an issue to a queue behind the queue's back.
- **Close** — there is no close. `state: 'accepted'` (or `'blocked'`) is the terminal marker and the file stays where it is; deleting or moving it is the repo's own housekeeping, never this skill's.
- **Search/list** — `grep -rl` over `$store`, or a title match on the filenames. A plain-text store is the one place where searching the **body** is trivial and needs no query language. Field filters parse only the opening YAML frontmatter, never body matches. Bare, single-quoted and double-quoted scalar values are equivalent. Missing/unclosed frontmatter, duplicate field keys or malformed values are errors to report. A full-text body search remains separate from a field filter.
- **Sub-issues** — the child's `parent:` field, holding the parent's number. One field instead of GitHub's separate REST calls, and read by the work loop as the same edge.

**`local.dir` is repo-relative, so anchor it before using it.** Each of these commands runs in its own process with no guaranteed cwd, and the work loop reads the **same** store from inside its worktrees — so both halves must resolve to one absolute directory or they file into different trees. The anchor is the **main working tree**, for the reason **Which tree is the tracker** in `implement-issue`'s `trackers/local.md` gives: the issue files are committed, so a linked worktree holds a stale copy of every one of them.

**Allocating the number is then the only race.** Numbers are sequential, so two creates can pick the same one:

```sh
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
[ -n "$main" ] || { echo "cannot resolve the main working tree" >&2; exit 1; }
dir=$(printf '%s' "$resolved" | jq -er '.issue.local.dir // empty' 2>/dev/null) || dir=
[ -n "$dir" ] || dir=.agents/issues
case "$dir" in /*) store=$dir ;; *) store=$main/$dir ;; esac
mkdir -p "$store"

# Claim the next number, write the issue into the claim, then publish it under its name.
# The claim is named by the NUMBER alone: a create under the final name would let two issues
# with different slugs both take 0007, because their file names differ and neither create
# fails.
tries=0
while :; do
  tries=$((tries + 1))
  [ "$tries" -le 50 ] || { echo "no free issue number after 50 tries in $store" >&2; exit 1; }
  # Leading zeros go before the arithmetic — `$((0008 + 1))` is an octal error in every
  # POSIX shell, and `$((0010 + 1))` is 9.
  last=$(ls "$store" | sed -n 's/^0*\([0-9][0-9]*\)[-.].*$/\1/p' | sort -n | tail -1)
  n=$(( ${last:-0} + 1 ))
  id=$(printf '%04d' "$n")
  claim=$store/$id.claim
  # noclobber makes the create fail rather than overwrite, so a lost race takes the next
  # number instead of eating an issue.
  if ! ( set -C; : > "$claim" ) 2>/dev/null; then
    # Two reasons a create fails, and only one of them is a race. Somebody holds this
    # number — its claim or its issue is there — so take the next one. Nothing is there:
    # the store cannot be written, and trying again would spin for ever.
    if [ -e "$claim" ] || [ "$(ls "$store" | grep -c "^$id-")" -gt 0 ]; then continue; fi
    echo "cannot create $claim: the issue store is not writable" >&2
    exit 1
  fi
  # Holding the claim is not yet owning the number: the claim's name is free again the
  # moment its last holder renamed it, so an issue may already sit under this number.
  [ "$(ls "$store" | grep -c "^$id-")" -eq 0 ] && break
  rm -f "$claim"
done
f=$store/$id-$slug.md
# The whole issue goes into the claim first — frontmatter and body — and only then does the
# claim take the issue's name. A run cut off before the rename leaves a claim, which no
# reader takes for an issue; one cut off after it leaves the finished issue. An empty file
# under an issue's name never exists.
cat "$draft" > "$claim" || { echo "could not write $claim" >&2; rm -f "$claim"; exit 1; }
mv "$claim" "$f"   # one rename: the claim becomes the issue file and nothing is left over
```

`$draft` is the drafted issue as a file — its frontmatter and its body, exactly as it is to be filed.

`set -C` is the same atomic create-or-fail the work loop's single-flight lock rests on, used here for the same reason: a test-then-create reopens the very window it is meant to close. A lost race is expected on a busy repo, not exceptional, so the loop takes the next number rather than reporting a failure. **A `NNNN.claim` left behind is a create that was cut short** between the claim and the rename: it is empty or holds a draft nobody published, its number stays unused — a gap, which is the normal state of the sequence — and it is safe to delete. **A create that fails with nothing in the way is not a race**: the store cannot be written, and the recipe stops there rather than counting upwards for ever.
