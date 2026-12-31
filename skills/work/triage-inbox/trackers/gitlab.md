# Tracker — GitLab (`glab`)

Pin the verified host and project throughout.

- Page `glab issue list --repo "$webUrl" --opened --order created_at --sort desc --per-page 100 --page <p> --output json` from 1. Filter lifecycle locally. Advance on full pages, end on short ones. Return nonzero on failure or malformed pages. Wrap catches offset shifts.
- Read every notes page below. `glab issue view --comments` truncates after twenty.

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

- Use `notes_anchor` including reverted edits, `unknown` on incomplete history. Read `glab issue view --repo "$webUrl" <iid> --output json` and `issue_notes`. Report and skip failed discussion reads. Use user note IDs and bodies for `comment_print`. System notes record events only.
- Check author, `last_edited_by` and `notes_editors`. Explain unknown editors and require adoption. Bind `glab api --hostname "$host" user` by username and ID. Match own markers by `author.id`.
- Search `glab issue list --repo "$webUrl" --search '<key terms>' --opened`. Filter `glab mr list --repo "$webUrl" --merged` and Git history since filing.
- Post via `glab issue note --repo "$webUrl" <iid> --message "$(cat <tmp>)"` or PUT `projects/$project/issues/<iid>/notes/<note-id>` with `-F body=@<tmp>`. Confirm through `issue_notes`. Never update the issue.
