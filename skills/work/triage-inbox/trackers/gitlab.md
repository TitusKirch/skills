# Tracker — GitLab (`glab`)

The **GitLab** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`. Every call goes to the host this repo resolves (`forgeHost`, else the remote), never `gitlab.com` by assumption — a self-hosted instance is the normal deployment.

- **Inbox** — `glab issue list --opened --per-page 100 --page <p> --output json` for `p` = 1, 2, … until a page comes back short, then the lifecycle exclusion applied **locally** over each issue's `labels`: `glab` has no negation qualifier to put it in. Newest first is `created_at` descending. One page is never the inbox.
- **Read** — `glab issue view <iid> --comments --output json` for the issue and its notes. System notes (label changes, mentions) are the tracker's own record, not anyone's text.
- **Authorship** — the issue's `author`, its `last_edited_by`, and the author of every system note that changed the title; GitLab shows the last editor of a description, not every editor in between. Each user's standing is the access level from `projects/:id/members/all/:user_id` (Developer, 30, or above), or a `trustedBots` id. An issue whose description was edited by more than one other person cannot be shown to be authorized throughout — the route is adoption, and the assessment says the history was not readable.
- **Run account** — `glab api user` (its `username` and `id`), once per run.
- **Earlier assessment** — `glab api "projects/:id/issues/<iid>/notes" --paginate`, then the note whose body opens with the marker **and** whose `author.id` is the run account's id.
- **Duplicates** — `glab issue list --search '<key terms>' --opened`; **already solved** — `git log --since` and `glab mr list --merged`, the date bound applied locally since `glab` has no `merged:>` qualifier.
- **Post** — a new assessment: `glab issue note <iid> --message "$(cat <tmp>)"`. An update in place: `glab api --method PUT "projects/:id/issues/<iid>/notes/<note-id>" -F body=@<tmp>`. Never `glab issue update`, which is the call that would reach labels or the description.
