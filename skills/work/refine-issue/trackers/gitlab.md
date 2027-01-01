# Tracker — GitLab (`glab`)

The **GitLab** branch of `refine-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

Use the [bundled resolver](../REFERENCE.md) with provider `gitlab`. Keep its `host`, `webUrl` and encoded `project`, and carry any explicit selection into driver calls.

- **Available** — `glab repo view "$webUrl"`; `glab label list --repo "$webUrl" --per-page 100 --page <n> --output json` fills the cache, from page 1 until one prints `[]`.
- **Read** — capture a successful `glab issue view --repo "$webUrl" <n> --output json` and project `{iid,title,description,author,state,labels,created_at,updated_at,web_url}` with `jq`. Read all notes with `sh "$skill/templates/work-loop.sh" ${forge_target:+--forge-target "$forge_target"} notes <n>` (`--comments` stops at 20). Failed read → stop without a readiness recommendation. Check note authors via **Author authority**, Developer (30) or higher via `glab api --hostname "$host" "projects/$project/members/all/$user_id"`.
- **Candidates** — the `candidates` command of **Finding the candidates** (`REFERENCE.md`), never a single `glab issue list`, which is one page.
- **Duplicates** — `glab issue list --repo "$webUrl" --search '<the issue’s key terms>' --output json`, over title and description, within this project only.
- **Already solved** — use `git log --since=` and `glab mr list --repo "$webUrl" --merged --output json`. For a date-bounded list use `glab api --hostname "$host" "projects/$project/merge_requests?state=merged&updated_after=<since>" --paginate`. After a successful read, filter by `merged_at` and show `{iid,title,merged_at,web_url}`. Say **merge request** in the report.
- **Write** — `glab api --hostname "$host" --method PUT "projects/$project/issues/<n>" --field description=@<tmp>` replaces the description and preserves trailing newlines. Autonomous replacement requires **The write and its approval** for replacement (`grant replace`), the project ID of `origin` on its resolved host, and the checks in **Bound to the revision it was built from**. Read back the description and its edit history. Read system notes through `notes` and use the server's description history to recover any replaced text it exposes.
- **Refinement states** — each write of **The refinement states** (`REFERENCE.md`) is one `glab issue update --repo "$webUrl" <n>` with `--label` / `--unlabel` for these labels only, each where that state is configured, read back with `glab issue view --repo "$webUrl" <n> --output json`:

  | Write                              | Flags                                                                                                                                               |
  | :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
  | claim                              | `--label "<refining>"`; on a second pass also `--unlabel "<awaitingApproval>"`                                                                      |
  | record                             | `--label "<awaitingApproval>" --unlabel "<refining>"`                                                                                               |
  | verified routed record             | add `awaitingApproval` with `--unlabel "<refining>,<needsRefinement>"`. Omit disabled claim.                                                        |
  | record of an **attended** pass     | the same with `--unlabel "<refining>,<needsTriage>"`, the marker only where it is on and the issue carries it; with `refining` off the marker alone |
  | way back, the inverse of the claim | `--unlabel "<refining>"`; `--label "<awaitingApproval>"` only where the claim replaced it                                                           |

  A claim's age is the `add` entry for the label in `glab api --hostname "$host" "projects/$project/issues/<n>/resource_label_events" --paginate`.

- **The approved label stays the human's** — `glab issue update --repo "$webUrl" <n> --label "<approved>" --unlabel "<needsTriage>,<awaitingApproval>"` is printed, never run: each label in `--unlabel` only where it is on and the issue carries it, the flag dropped where neither is (**Report output** in `REFERENCE.md`).

Use canonical lifecycle names and honor label opt-outs. Reconcile custom mappings before use. A label may be the **project's** or the **group's** and applies by name either way, so resolve against both before reporting one as unresolvable.

The attended write, behind its compare:

```sh
# $n the issue, $read the file holding the description exactly as the preview was built from it,
# $new that text followed by the block.
now=$(mktemp) && json=$(glab issue view --repo "$webUrl" "$n" --output json) &&
  printf '%s' "$json" | jq -sje '.[0].description | strings' > "$now" ||
  { echo "the description could not be re-read, nothing written" >&2; exit 1; }
cmp -s "$read" "$now" || { echo "the description moved, nothing written" >&2; exit 1; } # rebuild the preview
glab api --hostname "$host" --method PUT "projects/$project/issues/$n" --field "description=@$new"
```
