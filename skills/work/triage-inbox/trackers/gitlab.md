# Tracker — GitLab (`glab`)

The **GitLab** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `gitlab`. Everything a run needs whatever its tracker stays in `REFERENCE.md`. Every call goes to the verified repository and host, never `gitlab.com` by assumption — a self-hosted instance is the normal deployment.

- **Inbox** — `inbox_page` for `walk_inbox` (**The inbox** in `REFERENCE.md`) is `glab issue list --repo "$webUrl" --opened --order created_at --sort desc --per-page 100 --page <p> --output json`, the cursor is the page number (`""` is page 1), and `next` is `p + 1` while a page comes back full, `null` once one comes back short. The lifecycle exclusion is applied **locally** over each issue's `labels`: `glab` has no negation qualifier to put it in. A `glab` call that fails, or prints anything but a list of issues, makes `inbox_page` return non-zero — never an empty page, which the walk would read as the end of the inbox. A page number is an offset, so issues closed above a saved page shift the rest up and the resumed run passes some of them by — the wrap reaches them; new issues shift it down, and a few are looked at twice.
- **The notes** — every note of the issue, **over all pages**, is `issue_notes` below: the one read the anchor, the editors and the comments a hold names are taken from. `glab issue view --repo "$webUrl" --comments` is **not** that read — it returns the oldest 20 notes and stops, so a retitle and its reversal after the twentieth note leave both its output and the final title unchanged.

  ```sh
  # gitlab-notes:begin
  # issue_notes <iid>: every note of the issue, all pages, as one JSON array. Non-zero where any
  # page failed or was not a list of notes — never the notes read so far. Page by page up to the
  # empty list behind the last one: `--paginate` exits 0 over a page that came back blank.
  issue_notes() {
    in_all= in_page=0
    while in_page=$((in_page + 1)); do
      in_rows=$(glab api "projects/$project/issues/$1/notes?per_page=100&page=$in_page" --hostname "$host") &&
        in_rows=$(printf '%s' "$in_rows" | jq -sc 'if length != 1 or (.[0] | type) != "array" then error("no list") else .[0][] end') || return 1
      [ -n "$in_rows" ] || break
      in_all="$in_all $in_rows"
    done
    printf '%s' "$in_all" | jq -sc .
  }
  # edit_kind: what a system note changed — "title", "body" or "" — read in every form GitLab
  # writes it: tags stripped, so the HTML retitle (`<p>changed title from <code class="idiff">`)
  # and the older Markdown one (`changed title from **…**`) read alike; a checklist or task table
  # toggle (`marked the checklist item **…** as completed`, earlier `marked the task …`) is an
  # edit of the description, though GitLab writes it in place of `changed the description`.
  GITLAB_EDIT_KIND='def edit_kind:
    if .system != true then ""
    else (.body // "" | gsub("<[^>]*>"; "") | sub("^\\s+"; "")) as $t
      | if ($t | test("^changed title from ")) then "title"
        elif ($t | test("^changed the description")) then "body"
        elif ($t | test("^marked the (checklist item|task table item|task) ")) then "body"
        else "" end
    end;'
  # notes_anchor <iid>: the revision anchor — the system notes that changed the title or the
  # description, counted and the newest dated; `unknown` where the notes cannot be read in full.
  notes_anchor() {
    na_notes=$(issue_notes "$1") || { printf 'unknown\n'; return 0; }
    printf '%s' "$na_notes" | jq -r "$GITLAB_EDIT_KIND"'
      def edits(k): [.[] | select(edit_kind == k)];
      def mark(e): "\(e | length)@\(e | map(.created_at) | max // "none")";
      "title:\(mark(edits("title")));body:\(mark(edits("body")))"' ||
      printf 'unknown\n'
  }
  # notes_editors <iid>: every author of a system note that changed the title, the description
  # or a checklist item, as a JSON array of {id, username} sorted by id; `unknown` where the
  # notes cannot be read in full.
  notes_editors() {
    ne_notes=$(issue_notes "$1") || { printf 'unknown\n'; return 0; }
    printf '%s' "$ne_notes" | jq -c "$GITLAB_EDIT_KIND"'
      [.[] | select(edit_kind != "") | .author | {id, username}] | unique_by(.id)' ||
      printf 'unknown\n'
  }
  # gitlab-notes:end
  ```

- **The revision** — `notes_anchor <iid>`: how many system notes changed the title or the description, and when the newest of each was made, `title:<count>@<time>;body:<count>@<time>` with `none` for the time where nothing was edited. Every edit adds a note, an undone one included. **A note is recognised in the form GitLab writes it, not the form its documentation quotes**: `edit_kind` above says which. A notes read that fails or is incomplete gives `unknown` (**The revision an assessment is bound to** in `REFERENCE.md`).
- **Read** — `glab issue view --repo "$webUrl" <iid> --output json` for the issue itself, and `issue_notes` for the discussion. System notes (label changes, mentions) are the tracker's own record, not anyone's text. A user note's `id` and `body` from `issue_notes` are what `comment_print` takes for a hold, and for checking one ([the ledger](../REFERENCE.md#the-ledger)) — a hold checked against a truncated list would read a comment past the cut as deleted. Where `issue_notes` fails, the issue is not assessed this run and the report says its discussion could not be read.
- **Authorship** — the issue's `author`, its `last_edited_by`, and `notes_editors <iid>`: the author of every system note in `issue_notes` that changed the title, the description or a checklist item, read by the same `edit_kind` as the anchor. Each user's standing is the access level from `projects/:id/members/all/:user_id` (Developer, 30, or above), or a `trustedBots` id. Every one of them has to be authorized for the text to count as authorized throughout; one who is not makes the route adoption. Where `notes_editors` prints `unknown`, the editors are unknown — the route is adoption, and the assessment says the history was not readable.
- **Run account** — `glab api --hostname "$host" user` (its `username` and `id`), once per run.
- **Earlier assessment** — `issue_notes`, then the note whose body opens with the marker **and** whose `author.id` is the run account's id.
- **Duplicates** — `glab issue list --repo "$webUrl" --search '<key terms>' --opened`; **already solved** — `git log --since` and `glab mr list --repo "$webUrl" --merged`, the date bound applied locally since `glab` has no `merged:>` qualifier.
- **Post** — a new assessment: `glab issue note --repo "$webUrl" <iid> --message "$(cat <tmp>)"`. An update in place: `glab api --hostname "$host" --method PUT "projects/$project/issues/<iid>/notes/<note-id>" -F body=@<tmp>`. Confirm the posted body through `issue_notes` on the same project. Never `glab issue update`, which is the call that would reach labels or the description.
