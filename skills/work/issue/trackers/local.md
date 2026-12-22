# Tracker — local (files)

The **local files** branch of `issue` — reached when `issue.tracker` resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The issues are **committed markdown files** in the repo — `<dir>/NNNN-slug.md`, `<dir>` being `issue.local.dir` (default `.agents/issues`), a sibling of `.agents/handoffs/` and committed for the same reason: an issue nobody can review or share is not worth filing. No service, no auth, no network. The layout, the frontmatter fields and how the work loop transitions them: `implement-issue`'s `trackers/local.md`; this is the create/update/search half.

- **Availability** — `<dir>` exists, or this is the repo's first local issue and the create makes it. Resolve it to the absolute `$store` below before touching it.
- **Catalogs** — none to cache. The frontmatter `labels` field holds free text, including `ai: hold` unless disabled. Lifecycle keys live in `state`.
- **Templates still apply.** `.github/ISSUE_TEMPLATE/` is a **repo** convention, not a GitHub feature: the body is composed from the chosen template exactly as for a forge.
- **Update** — resolve `$store` as the create does, its branch check included, then rewrite the file. Frontmatter fields are one line each; the body is prose. Never touch `state` or `assignee` here: those are the work loop's, and writing them from this skill hands an issue to a queue behind the queue's back.
- **Close** — there is no close. `state: 'accepted'` (or `'blocked'`) is the terminal marker and the file stays where it is; deleting or moving it is never this skill's.
- **Search/list** — `grep -rl` over `$store`, or a title match on the filenames. A plain-text store needs no query language to search the **body**. Field filters parse only the opening YAML frontmatter, never body matches. Bare, single-quoted and double-quoted scalar values are equivalent. Missing/unclosed frontmatter, duplicate field keys or malformed values are errors to report.
- **Sub-issues and prerequisites** — the child's `parent:` holds the parent's number and provides shared-branch ordering. `B`'s `blockedBy:` lists its prerequisites (`blockedBy: [38]`). Read each field back from the child's frontmatter.

**`local.dir` is repo-relative, so anchor it before using it.** Each of these commands runs in its own process with no guaranteed cwd, and the work loop reads the **same** store from inside its worktrees. The anchor is the **main working tree**, on the branch that holds the tracker: the issue files are committed, so a linked worktree or another branch holds a stale copy of every one of them (**Which tree is the tracker** in `implement-issue`'s `trackers/local.md`).

**Allocating the number is then the only race.** Numbers are sequential, so two creates can pick the same one:

```sh
# local-create:begin
# The first record is the main working tree, or a bare repository, which has none.
trees=$(git worktree list --porcelain) || exit 1   # outside a repository
main=$(printf '%s\n' "$trees" | awk 'NR == 1 { tree = substr($0, 10) } NR == 2 && $0 != "bare" { print tree }')
dir=$(printf '%s' "$resolved" | jq -er '.issue.local.dir // empty' 2>/dev/null) || dir=
[ -n "$dir" ] || dir=.agents/issues
case "$dir" in
/*) store=$dir ;;
*) [ -n "$main" ] || { echo "no main working tree to file issues in (a bare repository has none)" >&2; exit 1; }
  store=$main/$dir ;;
esac
# In the tree, only on pr.base, else origin's default branch: another branch's copy may lack the
# newest numbers. Where neither resolves, the branch checked out counts.
case "$dir" in
/* | ../*) ;;   # outside the tree: the same on every branch
*) base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
  [ -n "$base" ] || base=$(git -C "$main" symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')
  head=$(git -C "$main" branch --show-current)
  [ -z "$base" ] || [ "$head" = "$base" ] ||
    { echo "nothing written: $main is on ${head:-no branch}, the issues are kept on $base" >&2; exit 1; } ;;
esac
mkdir -p "$store"

# Claim the next number, write the issue into the claim, then publish it under its name.
# The claim is named by the NUMBER alone: under the final names, two issues with different
# slugs could both take 0007.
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
  # noclobber: a lost race fails here instead of eating an issue.
  if ! ( set -C; : > "$claim" ) 2>/dev/null; then
    # Its claim or its issue is there: somebody holds this number, so take the next one.
    # Nothing is there: the store cannot be written, and trying again would spin for ever.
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
# The whole issue goes into the claim first — frontmatter and body: a run cut off before the
# rename leaves a claim, which no reader takes for an issue, never an empty issue.
cat "$draft" > "$claim" || { echo "could not write $claim" >&2; rm -f "$claim"; exit 1; }
mv "$claim" "$f"   # one rename: the claim becomes the issue file and nothing is left over
# local-create:end
```

`$draft` is the drafted issue as a file — its frontmatter and its body, exactly as it is to be filed.

**A `NNNN.claim` left behind is a create that was cut short** between the claim and the rename: it is empty or holds a draft nobody published, its number stays unused, and it is safe to delete.

## Set or clear a hold

Resolve `ai: hold` in the main tree. Stop on `work: false`, `work.labels.hold: false`, a different work tracker or a migration hold. The target must belong to the local work store (`work.local.dir`, then `issue.local.dir`, then `.agents/issues`). Plan the requested change on its own line as a commit of that issue file in the main tree. Wait for explicit confirmation.

Set `$lock` and `$loop` to the validated `worklock.sh` and `work-loop.sh` paths from the [hold's optional dependency](../REFERENCE.md#labels-that-start-something). After confirmation:

1. In the main tree, take `sh "$lock" acquire store <run>` with a run id from `sh "$lock" id`. Wait for release up to a minute and retry only on a confirmed change. Check the tracker branch (`pr.base`, then the remote default), the confirmed hold configuration and `sh "$loop" unedited "$main" "$f"`. A failed check stops before editing.
2. Read a snapshot under the lock. With `sh "$loop" local-hold "$main" "$snapshot"`, 0 means clear and 3 held. Report other results as read errors, including malformed frontmatter or labels, duplicate fields or hold entries. If the hold already matches the request, report it and stop.
3. Add or remove only the exact `ai: hold` value in the opening `labels` flow array. Write an added entry in single quotes and double any apostrophe in it. If the field is absent, insert it in the opening frontmatter. Preserve the other entries' values and order and every byte outside the field. Validate the result with the same parser and replace the file only if it still matches the snapshot.
4. Commit with `git -C "$main" commit -m '<message>' -- "$f"` while holding the lock. Keep this commit separate from any other edit. If the commit fails, restore the snapshot only if the file still contains this operation's edit and the commit did not land. Release the lock on every exit. Report the local commit SHA on success.

Read back the committed hold. The loops must check it under the same store lock before claim, reclaim, advance or worker launch. A lease owner finishes and hands off with the hold still in place.
