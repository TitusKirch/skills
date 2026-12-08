# Tracker — GitLab (`glab`)

The **GitLab** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

**Label moves** — `glab issue update <iid> --label … --unlabel …`, against the host resolved per repo (**The forge and its host** in `REFERENCE.md`), with `--assignee "+<user>"` on the lease, and `--assignee "-<user>"` where it is given back or reclaimed, if the claim added that user. A bare name replaces everyone. Which labels: **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the description was changed after the label (**Author authority** in `REFERENCE.md`), on a first review and a re-review alike:

```sh
sh "$skill/templates/work-loop.sh" approved gitlab <iid> review
```

The claim took the label off, so this reads the last time `approved` was added, whether or not it was removed since; never added, the first changes-requested label. An approval withdrawn before the claim is not looked for: `implement-issue` claims only under a standing label. The first line is the approval, the second every change of the description since:

- **`approved: none`** → neither opening label was ever added: `escalated`, with a comment saying that no approval was found. With `labels.approved: false` it is the normal answer and escalates nothing.
- **An empty list** on the second line → the description is the requirement.
- **A change since by someone below Developer** → GitLab does not hand back the earlier description on every instance, so there is usually no approved revision to read: `escalated`, never a review against the newer text.
- **A non-zero exit** is a failed read, not a verdict.

**Hint follow-ups** — only the one write the kind's checked route names (**The committed value is the approval** in `REFERENCE.md`), by the rules of [Concurrent reviews](../REFERENCE.md#concurrent-reviews). Read with the two commands below, which print every page or fail; check the status **before** handing the output to `jq`: piped straight in, a failed read looks like no match.

- **`issue`** — look through every open issue, `sh "$skill/templates/work-loop.sh" open-issues`, never a list capped at a limit, for the `Hint id: <id>` line. One match is linked. None → `glab issue create`, with the repo's `needsTriage` label where it names one and never a lifecycle label, then look again.
- **`collect`** — check that the collection is open, then look through its description and every note, `sh "$skill/templates/work-loop.sh" notes <iid>`, system notes dropped. One match is linked, reported as `checked` or `unchecked`, so that the verdict can say a ticked hint came back. None → add the entry as a note of its own with `glab issue note <iid> -m …`, never by rewriting the description, then look again.
- **Never `/duplicate`, close or delete** to settle a duplicate: keep and report every match.

**The merge request's hint list** (`onDone: list`) is a `## Review hints` section of its description, rewritten in place with `glab mr update`, everything outside it kept.
