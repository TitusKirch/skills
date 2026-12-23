# Tracker — GitLab (`glab`)

The **GitLab** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Shared rules are in `REFERENCE.md`.

**Label moves** use one `glab issue update --repo "$webUrl" <iid> --label … --unlabel …` on the resolved host. For [lease assignment](../REFERENCE.md#lease-assignee), add `--assignee "+<user>"` on claim or `--assignee "-<user>"` on exit. Read back both fields.

**Approved revision** on every review:

```sh
sh "$skill/templates/work-loop.sh" approved gitlab <iid> review
```

Reads the last `approved` addition (or first changes-requested), even after removal. Output gives the approval, then all later description edits.

- **`approved: none`** → escalate and comment that no approval was found, except when `labels.approved: false`.
- **Empty edit list** → use the current description.
- **Edit by someone below Developer** → use the approved description and apply [Author authority](../REFERENCE.md#author-authority). Never review against the newer text. Escalate if GitLab cannot show the approved description.
- **Non-zero exit** → failed read.

**Hint follow-ups** use the checked route's single [approved write](../REFERENCE.md#concurrent-reviews). Check paginated reads' exit status before parsing with `jq`.

- **`issue`** — run `sh "$skill/templates/work-loop.sh" open-issues`. Link one `Hint id: <id>` match. With none, `glab issue create --repo "$webUrl"` with configured `needsTriage` and no lifecycle label, then search again.
- **`collect`** — confirm the collection is open. Search its description and `sh "$skill/templates/work-loop.sh" notes <iid>`, excluding system notes. Link one match and report `checked` or `unchecked`. With none, run `glab issue note --repo "$webUrl" <iid> -m …` and search again.
- Keep and report every duplicate. Skip `/duplicate`, close and delete.

**`onDone: list`** replaces only the merge request description's `## Review hints` section via `glab mr update --repo "$webUrl"`.

## The merge request head

[Verifying the pushed head](../REFERENCE.md#verifying-the-pushed-head) uses `refs/merge-requests/<iid>/head` as `$source_ref` and the bound MR's head SHA, read before the fetch, as `$assessed_head`.

## The verdict comment

`glab mr note --repo "$webUrl" "$iid" --message "$(cat <file>)"` for `pr`, `glab issue note --repo "$webUrl" <n> --message "$(cat <file>)"` for `issue`.

## Late CI assignee removal

On the resolved host, read `glab api --hostname "$host" "projects/$project/issues/$iid/resource_label_events" --paginate` and all notes via `sh "$skill/templates/work-loop.sh" notes <iid>`. Keep system notes. Prove the lease added the assignee and the assignment stayed unchanged through the marker.

After the marker, its escalation label events and exactly one `system: true` note removing only that assignee must be contiguous in any order. Every event's `user.id` and the note's `author.id` must match the marker author. Require identical `created_at` values.

Leave the issue and marker as they stand if identity or order is ambiguous, history unreadable, removal unproven, or another assignee note or intervening issue or MR activity appears.
