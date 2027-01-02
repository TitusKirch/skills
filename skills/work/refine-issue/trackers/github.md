# Tracker — GitHub

Apply [GitHub plan comments](../REFERENCE.md#github-plan-comments) before using body rules. A verified selection supplies the brief.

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
  | verified routed record             | add `awaitingApproval` with `--remove-label "<refining>,<needsRefinement>"`. Omit disabled claim.                                                        |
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

## Plan publication

For an external report require explicit maintainer adoption of the exact displayed title,
body and revision and a choice to use comments. Preserve the report byte for byte. Never
migrate discussion or publish a saved body edit here. Body grants authorize neither post.
Keep proposal-only and unattended restrictions. Without authorized publication retain
the draft privately and withhold readiness.

1. With decisions settled, run the lookup at `prepare`. Preview its `marker`, LF and the complete
   plan as one comment. Obtain separate permission for this post at this issue and revision.
2. Under lock repeat the checks and compare the marker. Post exact JSON `{body}` via
   `gh api --hostname "$host" "repos/$repository/issues/$n/comments" --input -`.
   Run `confirm` on readback. Show the plan, ID, revision and returned `confirmation`.
3. Require the maintainer to select those exact bytes. They post `confirmation` alone
   as a second comment or explicitly authorize that post as their verified account.
   Repeat `confirm` and compare before posting. For either post read by returned ID first,
   otherwise exhaust pages. Match destination, author ID and exact bytes. Reuse one
   verified match. Retry only proven absence with renewed checks and authority.
4. For this first `refine` readback replace the empty intake expectation with the
   authorized confirmation line, its comment ID and author ID joined by spaces. Require
   the intended plan and both verified IDs. On later passes reuse the verified pair
   without reposting. Only then record readiness and show both links and revisions for
   separate human approval. A partial selection needs human confirmation before resuming.
