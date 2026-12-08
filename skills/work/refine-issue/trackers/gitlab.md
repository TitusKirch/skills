# Tracker — GitLab (`glab`)

The **GitLab** branch of `refine-issue` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

**Every call runs against the host this repo resolves, never `gitlab.com` by assumption**: the root `forgeHost` key, else the host in the `origin` remote, else whatever `glab` is already configured for (**The forge and its host** in the `issue` skill's REFERENCE). Pass it as `GITLAB_HOST`, to the commands of `work-loop.sh` too, and let the CLI keep the credentials. Name the host in the report wherever it is not `gitlab.com`. On a self-hosted instance a wrong host looks like an authentication failure.

- **Available** — `glab repo view`; `glab label list --per-page 100 --page <n> --output json` fills the cache, from page 1 until one prints `[]`.
- **Read** — `glab issue view <n> --output json`, always as JSON: it returns the whole issue, so pick the fields locally. Every note: `sh "$skill/templates/work-loop.sh" notes <n>`, since `--comments` stops at the oldest 20. A non-zero exit → report that the discussion could not be read and stop, with no readiness recommendation. Notes are judged by **Author authority** in `REFERENCE.md`: an access level of at least **Developer (30)**, read from `projects/:id/members/all/:user_id`, inheritance included.
- **Candidates** — the `candidates` command of **Finding the candidates** (`REFERENCE.md`), never a single `glab issue list`, which is one page.
- **Duplicates** — `glab issue list --search '<the issue’s key terms>' --output json`, over title and description, within this project only.
- **Already solved** — `git log --since=` runs unchanged. The other half is `glab mr list --merged --output json`, with the date bound applied locally over each entry's `merged_at`; where the bound matters more than the page size, `glab api 'projects/:id/merge_requests?state=merged&updated_after=<since>'`. Say **merge request** in the report.
- **Write** — `glab api --method PUT projects/:id/issues/<n> --field description=@<tmp>`, once, after confirmation, **attended only**: it replaces the whole description. `glab issue update --description "$(cat <tmp>)"` would drop the last newlines and send an unreadable file as no change. The autonomous mode prints it as the pending write, standing approval or not. Attended, it is bound to the revision read (**Bound to the revision it was built from** in `REFERENCE.md`), by the compare below, and read back afterwards.
- **Refinement states** — each write of **The refinement states** (`REFERENCE.md`) is one `glab issue update <n>` with `--label` / `--unlabel` for these labels only, each where that state is configured, read back with `glab issue view <n> --output json`:

  | Write                              | Flags                                                                                                                                                       |
  | :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | claim                              | `--label "<refining>"`; on a second pass also `--unlabel "<awaitingApproval>"`                                                                              |
  | record                             | `--label "<awaitingApproval>" --unlabel "<refining>"`                                                                                                       |
  | record of an **attended** pass     | the same with `--unlabel "<refining>,<needsTriage>"`, the marker only where it is configured and the issue carries it; with `refining` off the marker alone |
  | way back, the inverse of the claim | `--unlabel "<refining>"`; `--label "<awaitingApproval>"` only where the claim replaced it                                                                   |

  A claim's age is the `add` entry for the label in `glab api projects/:id/issues/<n>/resource_label_events --paginate`.

- **The approved label stays the human's** — `glab issue update <n> --label "<approved>" --unlabel "<needsTriage>,<awaitingApproval>"` is printed, never run: each label in `--unlabel` only where it is configured and the issue carries it, the flag dropped where neither is (**Report output** in `REFERENCE.md`).

**The label shape is the config's.** The lifecycle names come from `work.labels.*` verbatim, scoped (`ai::ready`) or flat. A label may be the **project's** or the **group's** and applies by name either way, so resolve against both before reporting one as unresolvable.

The attended write, behind its compare:

```sh
# $n the issue, $read the file holding the description exactly as the preview was built from it,
# $new that text followed by the block.
now=$(mktemp) && json=$(glab issue view "$n" --output json) &&
  printf '%s' "$json" | jq -sje '.[0].description | strings' > "$now" ||
  { echo "the description could not be re-read, nothing written" >&2; exit 1; }
cmp -s "$read" "$now" || { echo "the description moved, nothing written" >&2; exit 1; } # rebuild the preview
glab api --method PUT "projects/:id/issues/$n" --field "description=@$new"
```
