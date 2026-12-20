# Tracker — GitLab (`glab`)

The **GitLab** branch of `issue` — reached when `issue.tracker` resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The same contract the GitHub driver meets, through the official GitLab CLI. Everything below runs against the host **The forge and its host** in `REFERENCE.md` resolved — use the verified `webUrl` for CLI reads and writes and `host` with `project` for API calls.

- **Availability** — `glab repo view "$webUrl"` (fails → not a GitLab project, wrong host, or `glab` not authenticated). Report the host that was tried; on a self-hosted instance a wrong host and a missing login look identical in the error otherwise.
- **Create** — `glab issue create --repo "$webUrl" --title <t> --description <d> [--label <l>] [--assignee <a>] [--milestone <m>]`. Labels are passed comma-separated. `glab` has no `--body-file`: write the body to a file and hand it over as below, on an update too.
- **Read one issue** — `glab issue view --repo "$webUrl" <n> --output json` (add `--comments` for the discussion), the counterpart of the GitHub driver's single-issue read, and the call every **update** makes first for the same reason. Always `--output json`: the default rendering wraps the body's lines.
- **Update** — `glab issue update --repo "$webUrl" <n> [--title …] [--description …] [--label …] [--unlabel …] [--assignee …]`; close with `glab issue close --repo "$webUrl" <n>`. **`--unlabel` is the counterpart of `gh`'s `--remove-label`**, and both flags may be given in one call, so a lifecycle flip is one atomic write.
- **Search/list** — `glab issue list --repo "$webUrl" --search <q> [--label …] [--assignee …]`, `--all`/`--closed` for state. `glab issue list --repo "$webUrl" --output json` gives the machine-readable form the queue reads.
- **Catalogs** — `glab label list --repo "$webUrl" --per-page 100 --page <n> --output json`, from page 1 until one prints `[]`; a single call is one page. Milestones via `glab api --hostname "$host" "projects/$project/milestones" --paginate`. GitLab labels are **project- or group-scoped**, and a group label is usable on the project without being listed among the project's own — resolve against both before reporting a label as unresolvable.
- **Issue templates** — GitLab's own convention is `.gitlab/issue_templates/*.md`. Read those **and** `.github/ISSUE_TEMPLATE/*` where a repo carries both (a migrated repo often does), and fill them per **Issue templates** in `REFERENCE.md`, which is tracker-neutral.
- **Sub-issues and prerequisites** — GitLab has no `sub_issue` endpoint. Both are the **linked-issue** relation, which the work loop reads as a prerequisite, so a parent → child edge is written as "the parent blocks the child" and the plan says so. On the dependent `B`, with `A` its prerequisite or parent: `glab api --hostname "$host" --method POST "projects/$project/issues/<B>/links" -f target_project_id=… -f target_issue_iid=<A> -f link_type=is_blocked_by`. Read back with `glab api --hostname "$host" "projects/$project/issues/<B>/links"`: `A`'s entry carries `link_type` from `B`'s side, `is_blocked_by` (and `blocks` listed on `A`). An instance that refuses the link type leaves the relation not applied. An epic is **not** the substitute: it is a group-level object with its own permissions, and a repo-scoped skill must not create one.

The body, in the same call as the command that sends it:

```sh
# glab-description:begin
# $f is the file with the body. The x keeps the last newlines, which `$(…)` drops. An unreadable
# or empty file stops here: glab drops an empty description, so this cannot clear one.
body=$(cat "$f" && printf x) && [ "$body" != x ] || { echo "$f is unreadable or empty, nothing sent" >&2; exit 1; }
# glab-description:end
glab issue create --repo "$webUrl" --title "$title" --description "${body%x}"
```
