# Tracker — GitLab (`glab`)

**Label moves** use one `glab issue update <iid> --label … --unlabel …` on the resolved host. Include `--assignee "+<user>"` on claim or `--assignee "-<user>"` on exit per [Lease assignee](../REFERENCE.md#lease-assignee). Read back labels and assignees.

**Approved revision** on every review:

```sh
sh "$skill/templates/work-loop.sh" approved gitlab <iid> review
```

This reads the last `approved` addition, or the first changes-requested label if none, including labels since removed by the claim. The first line is the approval, the second all later description edits.

- **`approved: none`** → escalate and comment that no approval was found, except when `labels.approved: false`.
- **Empty edit list** → use the current description.
- **Edit by someone below Developer** → escalate if GitLab cannot show the approved description. Apply [Author authority](../REFERENCE.md#author-authority).
- **Non-zero exit** → failed read.

**Hint follow-ups** use the single write the checked route approves under [Concurrent reviews](../REFERENCE.md#concurrent-reviews). Check the paginated reads' exit status before parsing with `jq`.

- **`issue`** — search `sh "$skill/templates/work-loop.sh" open-issues` for `Hint id: <id>`. Link one match. With none, use `glab issue create` with configured `needsTriage` and no lifecycle label, then search again.
- **`collect`** — confirm the collection is open. Search its description and `sh "$skill/templates/work-loop.sh" notes <iid>`, excluding system notes. Link one match and report `checked` or `unchecked`. With none, use `glab issue note <iid> -m …` and search again.
- Keep and report every duplicate. Skip `/duplicate`, close and delete.

**`onDone: list`** replaces only the merge request description's `## Review hints` section via `glab mr update`.

## Late CI assignee removal

Read every page of `projects/:id/issues/<iid>/resource_label_events` with `glab api --paginate` on the resolved host, and of the issue's notes with `sh "$skill/templates/work-loop.sh" notes <iid>`. Keep system notes. The claim record must prove the lease added that assignee. Verify continuous assignment from claim to marker, with no assignee changes in between.

After the marker, the escalation label events and one `system: true` note removing exactly that assignee must form a contiguous group in any order. Each event's `user.id` and the note's `author.id` must match the marker author's ID. All group members must have equal `created_at` values, with zero tolerance.

An ambiguous identity or event order, unreadable history, unproven removal, other assignee note or intervening issue or merge request activity stops late CI. Leave the issue and marker as they stand.
