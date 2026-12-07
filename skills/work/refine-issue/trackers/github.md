# Tracker — GitHub (`gh`)

The **GitHub** branch of `refine-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Available** — `gh repo view --json nameWithOwner`.
- **Read** — `gh issue view <n> --json title,body,comments,labels,createdAt,url`; the comments are part of the brief, judged by **Author authority** in `REFERENCE.md`.
- **Candidates** — the `candidates` command of **Finding the candidates** (`REFERENCE.md`). GitHub ignores a label's case; `gh label list --limit 1000` (via the cache) resolves what the configured strings actually are; a list as long as its limit is cut off, so raise it.
- **Duplicates** — `gh search issues --repo <owner>/<repo> --state open`.
- **Refinement states** — each write of **The refinement states** (`REFERENCE.md`) is one `gh issue edit <n>` with these labels only, each where that state is configured, never `--body-file` in the same call, read back with `gh issue view <n> --json labels`:

  | Write                              | Flags                                                                                                                                                            |
  | :--------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | claim                              | `--add-label "<refining>"`; on a second pass also `--remove-label "<awaitingApproval>"`                                                                          |
  | record                             | `--add-label "<awaitingApproval>" --remove-label "<refining>"`                                                                                                   |
  | record of an **attended** pass     | the same with `--remove-label "<refining>,<needsTriage>"`, the marker only where it is configured and the issue carries it; with `refining` off the marker alone |
  | way back, the inverse of the claim | `--remove-label "<refining>"`; `--add-label "<awaitingApproval>"` only where the claim replaced it                                                               |

  A claim's age is the `labeled` event's `created_at` in `gh api repos/{owner}/{repo}/issues/<n>/timeline --paginate`.

- **Write** — `gh issue edit <n> --body-file <tmp>`, once, after confirmation, **attended only**: it replaces the whole body. The autonomous mode prints it as the pending write, standing approval or not. Attended, it is bound to the revision read (**Bound to the revision it was built from** in `REFERENCE.md`), by the compare below, and `userContentEdits` is read afterwards.
- **The approved label stays the human's** — `gh issue edit <n> --add-label "<approved>" --remove-label "<needsTriage>" --remove-label "<awaitingApproval>"` is printed, never run, each `--remove-label` only where that label is configured and the issue carries it (**Report output** in `REFERENCE.md`).

The attended write, behind its compare:

```sh
# $n the issue, $read the file holding the body exactly as the preview was built from it, $new
# that body followed by the block. jq -s and `strings` refuse an answer without a body.
now=$(mktemp) && json=$(gh issue view "$n" --json body) &&
  printf '%s' "$json" | jq -sje '.[0].body | strings' > "$now" ||
  { echo "the body could not be re-read, nothing written" >&2; exit 1; }
cmp -s "$read" "$now" || { echo "the body moved, nothing written" >&2; exit 1; } # rebuild the preview
gh issue edit "$n" --body-file "$new"
```
