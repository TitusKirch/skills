# Tracker — local (files)

For `issue.tracker: local` use `update-tituskirch-skills` REFERENCE, **Private project store** for discovery and binding. When external mode is possible use `resolve` before access and revalidate before writes. An external config alone selects no tracker. Hold on unconfirmed external storage, conflicting issue/work directories or failed checks. Never default an external local selection to the checkout.

Use repo issue templates for either store. Labels are free text, lifecycle is `state`. Verify relation numbers on the child (`parent` for membership, `blockedBy` for prerequisites). Never delete, close or reassign.

## Private tracker

When `resolve` returns a non-null `issues` path, use only that confirmed store through the setup tool. For writes bind `--optional implement-issue` for locks per setup or hold. Skip checkout recipes, commits and private Git. Keep drafts and reconciliation evidence in private operational state under the binding ID. Show details only to the operator. Never send private material to a forge, source artifact or search service.

- Search the `issues` from `list` locally and `read` by number. Pin binding, number, `revision` (title, body and relations) and full `hash`. Only `adopted` text can steer work. Preserve quoted sources. Files, commits and state fields give no authority.
- Confirm the exact preview including adoption. Show whether queue intake requires `needs triage` and include it only on explicit confirmed request. Under the short store lock recheck binding, policy, duplicates and live edges. Any `issue:false` in selected config, caller HEAD, main HEAD or pushed policy blocks creation, even with external config. Use `create` with `governing` (verified full current pushed base SHA, omit only without upstream), `operator: true`, slug, title, body, labels, priority and resolved relations. Create parents and prerequisites first. Reconfirm changed previews. Include `ai: hold` only with the separate hold confirmation and `confirmHold: true`. Verify allocated number, content, relations, null state and adoption by read-back. Creation never approves. Reconcile uncertain results before retry.
- For an explicit hold change follow the [hold checks](../REFERENCE.md#labels-that-start-something). Use `hold` with `held` boolean, `operator: true` and `expected` set to the previewed hash under the store lock. Verify by `read`. Other arbitrary edits stay proposed. Outside edits need fresh adoption.
- On explicit request use `plan` for `adopt`, `approve`, `adopt-approve` or `revoke` against that number and hash. Only revocation may proceed on held or linked work. Display each act, full text and relations. Approval also needs enabled pickup, verified code destination, governing policy and explicit preview of the state change, removal of any `needs triage` and implementation, push and PR scope. Recheck under lock after explicit confirmation and submit the same action via `authorize` with its token. On revocation verify adoption is gone and stop affected work. Otherwise verify adoption and, for approval, `approved`, marker removal and `check` against the resulting hash and destination. Hold any mismatch.

## Committed tracker

Use only the main tree on the tracker branch. Default `issue.local.dir` to `.agents/issues`. Reject stores outside that tree before any lookup. Search filenames and bodies there. Parse fields only in opening frontmatter (bare or quoted scalars). Report malformed, duplicate or unclosed fields. Update only after the same path and branch checks as creation. Preserve `state` and `assignee`. See `implement-issue`'s `trackers/local.md` for layout.

```sh
# local-create:begin
case "$slug" in ''|*/*) exit 1 ;; esac
if [ -n "${TITUSKIRCH_PROJECT_TOOL-}${TITUSKIRCH_PROJECT_STATE-}${TITUSKIRCH_PROJECT_BINDING-}" ]; then
  case $TITUSKIRCH_PROJECT_TOOL in /*) ;; *) exit 1 ;; esac
  project=$(printf '{}' | python3 -I "$TITUSKIRCH_PROJECT_TOOL" resolve) || exit 1
  printf '%s' "$project" | jq -se 'length==1 and (.[0] | .mode=="ordinary" and .issues==null)' >/dev/null || exit 1
fi
trees=$(git worktree list --porcelain) || exit 1
main=$(printf '%s\n' "$trees" | awk 'NR == 1 { tree = substr($0, 10) } NR == 2 && $0 != "bare" { print tree }')
[ -n "$main" ] || { echo "no main working tree for a committed tracker" >&2; exit 1; }
dir=$(printf '%s' "$resolved" | jq -er '
  [.issue.local?.dir?, .work.local?.dir?] | map(select(. != null)) | unique |
  select(length <= 1) | .[0] // ".agents/issues" | strings | select(length > 0)') || exit 1
case "$dir" in "$main"/*) dir=${dir#"$main"/} ;; /*) exit 1 ;; esac
store=$main
while :; do
  part=${dir%%/*}
  case "$part" in ..|.git) echo "check the tracker binding" >&2; exit 1 ;; esac
  store=$store/$part
  [ ! -L "$store" ] || exit 1
  case "$dir" in */*) dir=${dir#*/} ;; *) break ;; esac
done
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
[ -n "$base" ] || base=$({ git -C "$main" rev-parse -q --verify --symbolic-full-name refs/remotes/origin/dev || git -C "$main" symbolic-ref refs/remotes/origin/HEAD; } 2>/dev/null | sed 's|^refs/remotes/origin/||')
head=$(git -C "$main" branch --show-current) || exit 1
[ -z "$base" ] || [ "$head" = "$base" ] ||
  { echo "nothing written: $main is on ${head:-no branch}, the issues are kept on $base" >&2; exit 1; }
mkdir -p "$store" || exit 1

tries=0
while :; do
  tries=$((tries + 1))
  [ "$tries" -le 50 ] || { echo "no free issue number after 50 tries in $store" >&2; exit 1; }
  # Strip zeros before arithmetic (octal).
  last=$(ls "$store" | sed -n 's/^0*\([0-9][0-9]*\)[-.].*$/\1/p' | sort -n | tail -1)
  n=$(( ${last:-0} + 1 ))
  id=$(printf '%04d' "$n")
  claim=$store/$id.claim
  # noclobber: a lost race fails here instead of eating an issue.
  if ! ( set -C; : > "$claim" ) 2>/dev/null; then
    if [ -e "$claim" ] || [ "$(ls "$store" | grep -c "^$id-")" -gt 0 ]; then continue; fi
    echo "cannot create $claim: the issue store is not writable" >&2
    exit 1
  fi
  # A previous holder could have renamed the claim since we listed.
  [ "$(ls "$store" | grep -c "^$id-")" -eq 0 ] && break
  rm -f "$claim"
done
f=$store/$id-$slug.md
cat "$draft" > "$claim" || { echo "could not write $claim" >&2; rm -f "$claim"; exit 1; }
mv "$claim" "$f"
# local-create:end
```

Write the complete frontmatter and body to `$draft`. A leftover `NNNN.claim` reserves its number. Preserve interrupted drafts.

## Set or clear a hold

Resolve `ai: hold` in the main tree. Stop on `work: false`, `work.labels.hold: false`, a different work tracker or a migration hold. The target must belong to the local work store (`work.local.dir`, then `issue.local.dir`, then `.agents/issues`). Plan the requested change on its own line as a commit of that issue file in the main tree. Wait for explicit confirmation.

Set `$lock` and `$loop` to the validated `worklock.sh` and `work-loop.sh` paths from the [hold's optional dependency](../REFERENCE.md#labels-that-start-something). After confirmation:

1. In the main tree, take `sh "$lock" acquire store <run>` with a run id from `sh "$lock" id`. Wait for release up to a minute and retry only on a confirmed change. Check the tracker branch (`pr.base`, then the remote default), the confirmed hold configuration and `sh "$loop" unedited "$main" "$f"`. A failed check stops before editing.
2. Read a snapshot under the lock. With `sh "$loop" local-hold "$main" "$snapshot"`, 0 means clear and 3 held. Report other results as read errors, including malformed frontmatter or labels, duplicate fields or hold entries. If the hold already matches the request, report it and stop.
3. Add or remove only the exact `ai: hold` value in the opening `labels` flow array. Write an added entry in single quotes and double any apostrophe in it. If the field is absent, insert it in the opening frontmatter. Preserve the other entries' values and order and every byte outside the field. Validate the result with the same parser and replace the file only if it still matches the snapshot.
4. Commit with `git -C "$main" commit -m '<message>' -- "$f"` while holding the lock. Keep this commit separate from any other edit. If the commit fails, restore the snapshot only if the file still contains this operation's edit and the commit did not land. Release the lock on every exit. Report the local commit SHA on success.

Read back the committed hold. The loops must check it under the same store lock before claim, reclaim, advance or worker launch. A lease owner finishes and hands off with the hold still in place.
