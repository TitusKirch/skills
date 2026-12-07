# Tracker — GitHub (`gh`)

The **GitHub** branch of `review-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

**Label moves** — `gh issue edit <n> --add-label … --remove-label …`, with `--add-assignee` on the lease and `--remove-assignee` where it is given back or reclaimed. Which labels: **What the review writes** in `REFERENCE.md`.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`), on a first review and a re-review alike:

```sh
sh "$skill/templates/work-loop.sh" approved github <n> review
```

The claim took the opening label off, so this reads the last time **either** opening label was set, whether or not it was removed since. An approval withdrawn before the claim is not looked for: `implement-issue` claims only under a standing label.

| `approved`   | The review                                                                                                                                                                     |
| :----------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `current`    | the body is the requirement, once `approval.login` has authority                                                                                                               |
| `revision`   | `text` is the requirement, plus what authorized editors changed in `later`, each revision judged by its own editor                                                             |
| `unreadable` | `escalated`, never a review against the newer text                                                                                                                             |
| `none`       | neither opening label was ever set: `escalated`, with a comment saying that no approval was found. With `labels.approved: false` it is the normal answer and escalates nothing |

A non-zero exit is a failed read, not a verdict: nothing is escalated as `none`.

**Hint follow-ups** — only on a verdict settled as `accepted`, before its label, and **only the one command the kind's checked route names** (**The committed value is the approval** in `REFERENCE.md`), never both. The text comes from a file, so that the shell runs none of its backticks; `<sha>` is the full reviewed SHA:

```sh
# issue: the file holds the hint's own verdict line, <title> is the hint in a few words.
sh "$skill/templates/work-loop.sh" hint-issue <hint id> <n> <sha> "<title>" < <file>
# collect: the file holds one line, `<kind> · <severity> — <what and where>`.
sh "$skill/templates/work-loop.sh" hint-collect <collection> <hint id> <n> <sha> < <file>
```

Both follow [Concurrent reviews](../REFERENCE.md#concurrent-reviews) and print one line:

- **Exit 0 — the hint is at its destination**: `created`, `added`, `linked` or `duplicate`, with the issue or entry. A collection's line says `checked` or `unchecked`; a `checked` one is a ticked hint that came back, and the verdict says so. `duplicate` names every match to report.
- **Exit 3, `hint-collect` only** — the collection is no open issue: **The missing collection** in `REFERENCE.md`.
- **Any other exit — routing is not settled**: no `accepted`, and the next review runs the same command under the same id.

**The pull request's hint list** (`onDone: list`) is a `## Review hints` section of the bound PR's body, written with `gh pr edit "$pr" --repo "$pr_repo" --body-file <file>`: re-read the body first, replace the section where it exists and append it where not, and keep everything outside it byte for byte.
