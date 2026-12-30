# Tracker — GitLab (`glab`)

Apply [coverage](../REFERENCE.md#coverage) across windows. Use the verified host and project. Capture exit status and all pages before local `jq -se` filtering with labels via `--arg`. Failed reads or error bodies leave dependent metrics unknown.

Use `glab api --hostname "$host" "projects/$project/<path>" --paginate` with these paths.

- **Candidates** — `issues?scope=all&state=all&updated_after=$start&per_page=100`.
- **Events** — `issues/<iid>/resource_label_events?per_page=100` gives `add` and `remove`. Match `label.name` to config keys. Use `created_at`, `user.id` and event `id`. Read `issues/<iid>/resource_state_events?per_page=100` for `state == "closed"`. Count every qualifying loop close as shipped. Disclose that manual closes count because the reason is unavailable.
- **Verdicts** — use non-system notes opening with `AI review —` on the issue and its [bound request](../REFERENCE.md#where-verdicts-are-read), regardless of current feedback settings. Use the authorized note id when it stands for a review start.
  - Read `issues/<iid>/notes?per_page=100`. The issue view stops at 20.
  - List `merge_requests?state=all&per_page=100` once. Match `source_project_id == target_project_id` in this project, `ai/<iid>-` prefix and `target_branch == pr.base` before checking uniqueness.
  - Read `merge_requests/<mr-iid>/notes?per_page=100` using the request's project-scoped iid.
- **Authority** — require Developer (30) or higher from `glab api --hostname "$host" "projects/$project/members/all/<user-id>"` or verified `trustedBots` identity. Unreadable levels prove nothing.
- **Drill-down** — `glab issue view --repo "$webUrl" <iid> --output json`.
