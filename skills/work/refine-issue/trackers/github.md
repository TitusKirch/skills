# Tracker — GitHub

Follow [the GitHub rule](../SKILL.md#1-load-config--resolve-tracker) before intake, including in workers. CLI examples follow. For native reads see `--github FILE` in work-loop.sh. Pass it before the verb. For unsupported calls require equivalent verified operations or hold.

- **Available** — `gh repo view "$qualified" --json nameWithOwner`.
- **Read** — `gh issue view --repo "$qualified" <n> --json number,title,body,author,state,labels,createdAt,updatedAt,url`. Read all comment pages, keeping whole bodies, authors, app identity and timestamps for **Author authority**.
- **Candidates** — the `candidates` command of **Finding the candidates** (`REFERENCE.md`). GitHub ignores a label's case; `gh label list --repo "$qualified" --limit 1000` (via the cache) resolves canonical names; a list as long as its limit is cut off, so raise it.
- **Duplicates** — `gh issue list --repo "$qualified" --state open --search <query> --json number,title,state,url`; read a match's full brief if needed.
- **Refinement states** — each write of **The refinement states** (`REFERENCE.md`) is one `gh issue edit --repo "$qualified" <n>` with these labels only, each where that state is configured, never `--body-file` in the same call, read back with `gh issue view --repo "$qualified" <n> --json labels`:

  | Write                              | Flags                                                                                                                                                    |
  | :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | claim                              | `--add-label "<refining>"`; on a second pass also `--remove-label "<awaitingApproval>"`                                                                  |
  | record                             | `--add-label "<awaitingApproval>" --remove-label "<refining>"`                                                                                           |
  | record of an **attended** pass     | the same with `--remove-label "<refining>,<needsTriage>"`, the marker only where it is on and the issue carries it; with `refining` off the marker alone |
  | way back, the inverse of the claim | `--remove-label "<refining>"`; `--add-label "<awaitingApproval>"` only where the claim replaced it                                                       |

  A claim's age is the `labeled` event's `created_at` in `gh api --hostname "$host" "repos/$repository/issues/<n>/timeline" --paginate`.

- **Write** — `gh issue edit --repo "$qualified" <n> --body-file <tmp>` replaces the body. For an autonomous pass, apply **The write and its approval** for replacement (`grant replace`) and pin reads and writes with `--repo <host>/<owner>/<repo>` for `origin`'s project. Follow **Bound to the revision it was built from** in `REFERENCE.md`, using paginated GraphQL `userContentEdits` before and after the write. Use its edit IDs and diffs to identify the predecessor and recover replaced text.
- **The approved label stays the human's** — `gh issue edit --repo "$qualified" <n> --add-label "<approved>" --remove-label "<needsTriage>" --remove-label "<awaitingApproval>"` is printed, never run, each `--remove-label` only where that label is on and the issue carries it (**Report output** in `REFERENCE.md`).

The attended write, behind its compare:

```sh
# $n the issue, $read the file holding the body exactly as the preview was built from it, $new
# that body followed by the block. jq -s and `strings` refuse an answer without a body.
now=$(mktemp) && json=$(gh issue view --repo "$qualified" "$n" --json body) &&
  printf '%s' "$json" | jq -sje '.[0].body | strings' > "$now" ||
  { echo "the body could not be re-read, nothing written" >&2; exit 1; }
cmp -s "$read" "$now" || { echo "the body moved, nothing written" >&2; exit 1; } # rebuild the preview
gh issue edit --repo "$qualified" "$n" --body-file "$new"
```
