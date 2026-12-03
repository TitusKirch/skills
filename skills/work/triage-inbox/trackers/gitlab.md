# Tracker — GitLab (`glab`)

The **GitLab** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`. Every call goes to the host this repo resolves (`forgeHost`, else the remote), never `gitlab.com` by assumption — a self-hosted instance is the normal deployment.

- **Inbox** — `inbox_page` for `walk_inbox` (**The inbox** in `REFERENCE.md`) is `glab issue list --opened --order created_at --sort desc --per-page 100 --page <p> --output json`, the cursor is the page number (`""` is page 1), and `next` is `p + 1` while a page comes back full, `null` once one comes back short. The lifecycle exclusion is applied **locally** over each issue's `labels`: `glab` has no negation qualifier to put it in. A `glab` call that fails, or prints anything but a list of issues, makes `inbox_page` return non-zero — never an empty page, which the walk would read as the end of the inbox. A page number is an offset, so issues closed above a saved page shift the rest up and the resumed run passes some of them by — the wrap reaches them; new issues shift it down, and a few are looked at twice.
- **The notes** — every note of the issue, **over all pages**, is `issue_notes` below: the one read the anchor, the title editors and the comments a hold names are taken from. `glab issue view --comments` is **not** that read — it returns the oldest 20 notes and stops, so a retitle and its reversal after the twentieth note leave both its output and the final title unchanged. A read that fails, or a page that is not a list of notes, fails the whole read: a prefix of the notes is never taken for all of them.

  ```sh
  # gitlab-notes:begin
  # issue_notes <iid>: every note of the issue, all pages, as one JSON array. Non-zero where any
  # page failed or was not a list of notes — never the notes read so far.
  issue_notes() {
    in_raw=$(glab api "projects/:id/issues/$1/notes?per_page=100" --paginate) || return 1
    printf '%s' "$in_raw" |
      jq -se 'if length > 0 and all(.[]; type == "array") then add else error("not every page is a list of notes") end'
  }
  # notes_anchor <iid>: the revision anchor — the system notes that changed the title or the
  # description, counted and the newest dated; `unknown` where the notes cannot be read in full.
  notes_anchor() {
    na_notes=$(issue_notes "$1") || { printf 'unknown\n'; return 0; }
    printf '%s' "$na_notes" | jq -r '
      def edits(p): [.[] | select(.system == true and (.body | startswith(p)))];
      def mark(e): "\(e | length)@\(e | map(.created_at) | max // "none")";
      "title:\(mark(edits("changed title from")));body:\(mark(edits("changed the description")))"' ||
      printf 'unknown\n'
  }
  # gitlab-notes:end
  ```

- **The revision** — `notes_anchor <iid>`: how many system notes changed the title (`changed title from …`) or the description (`changed the description`), and when the newest of each was made, `title:<count>@<time>;body:<count>@<time>` with `none` for the time where nothing was edited. Every edit adds a note, an undone one included. A notes read that fails or is incomplete gives `unknown` (**The revision an assessment is bound to** in `REFERENCE.md`).
- **Read** — `glab issue view <iid> --output json` for the issue itself, and `issue_notes` for the discussion. System notes (label changes, mentions) are the tracker's own record, not anyone's text. A user note's `id` and `body` from `issue_notes` are what `comment_print` takes for a hold, and for checking one ([the ledger](../REFERENCE.md#the-ledger)) — a hold checked against a truncated list would read a comment past the cut as deleted. Where `issue_notes` fails, the issue is not assessed this run and the report says its discussion could not be read.
- **Authorship** — the issue's `author`, its `last_edited_by`, and the author of every system note in `issue_notes` that changed the title; GitLab shows the last editor of a description, not every editor in between. Each user's standing is the access level from `projects/:id/members/all/:user_id` (Developer, 30, or above), or a `trustedBots` id. An issue whose description was edited by more than one other person cannot be shown to be authorized throughout — the route is adoption, and the assessment says the history was not readable. Where `issue_notes` fails, the title editors are unknown — the route is adoption, for the same reason.
- **Run account** — `glab api user` (its `username` and `id`), once per run.
- **Earlier assessment** — `issue_notes`, then the note whose body opens with the marker **and** whose `author.id` is the run account's id.
- **Duplicates** — `glab issue list --search '<key terms>' --opened`; **already solved** — `git log --since` and `glab mr list --merged`, the date bound applied locally since `glab` has no `merged:>` qualifier.
- **Post** — a new assessment: `glab issue note <iid> --message "$(cat <tmp>)"`. An update in place: `glab api --method PUT "projects/:id/issues/<iid>/notes/<note-id>" -F body=@<tmp>`. Never `glab issue update`, which is the call that would reach labels or the description.
