# Tracker — GitLab (`glab`)

The **GitLab** branch of `report-loop` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`. Every call goes to the host this repo resolves (`forgeHost`, else the remote), never `gitlab.com` by assumption — a self-hosted instance is the normal deployment.

The same three rules as every read in this skill: capture before filtering, filter in a local `jq -se` with the label as an `--arg` value, and accept only page arrays — an error body on stdout is never zero events. A read that fails makes that issue **unreadable** for the metrics that rest on it (**Coverage** in `REFERENCE.md`).

- **Issues in scope** — `glab api "projects/:id/issues?scope=all&state=all&updated_after=$start&per_page=100" --paginate`, captured and slurped. `updated_after` matches the last update, so an issue with a lifecycle event inside the period is always in the list; the period's filter is applied to the events.
- **Lifecycle events** — `glab api "projects/:id/issues/<iid>/resource_label_events?per_page=100" --paginate`: each `add` or `remove` with `label.name`, `created_at` and `user.id`, matched to the config keys locally. The **shipped** record is `resource_state_events` with `state == "closed"` inside the period; GitLab records no close reason, so every close counts, a close by hand included — the report says that its shipped count is the closes.
- **Verdicts** — the notes that open with `AI review —`, all pages (`glab issue view --comments` stops at the oldest 20 notes and is not this read):
  - **`issue`** — `glab api "projects/:id/issues/<iid>/notes?per_page=100" --paginate`.
  - **`pr`** — the notes of the issue's **bound** merge request: in this project (`source_project_id == target_project_id`), its source branch `ai/<iid>-…` or `ai/queue/<iid>-…` with the number delimited, found by `glab api "projects/:id/merge_requests?state=all&per_page=100" --paginate` and matched locally, then `glab api "projects/:id/merge_requests/<mr-iid>/notes?per_page=100" --paginate` — the merge request's **project-scoped** iid, never its global id. Two or more bound merge requests are ambiguous: that issue's verdicts are unreadable. None → the issue's notes.
  - System notes (`system: true`) are never verdicts.
- **Authority** — an access level of at least Developer (30) from `glab api "projects/:id/members/all/<user-id>"`, or a `trustedBots` id; read once per author per run. An unreadable level is not authority.
- **Run records** — as on every tracker: counted only where the loop wrote one and an authorized author wrote it.
- **Drill-down** — `glab issue view <iid> --output json` names each issue, and only when the drill-down was asked for.
