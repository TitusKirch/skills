# Tracker — local (files)

The **local files** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The issues are **committed markdown files** — `<dir>/NNNN-slug.md`, `<dir>` from `work.local.dir` falling back to `issue.local.dir` and then `.agents/issues`, in the **main working tree**. The layout and frontmatter are the ones `work-implement`'s `trackers/local.md` states; a per-issue worktree's copy is a checkout artifact this skill neither reads nor writes.

- **Inbox** — every file whose top-level frontmatter `state` is absent, empty or `null` (a freshly filed issue carries no `state:` line). Parse only the opening frontmatter, never a whole-file `grep`: a code example in the body must not decide anything. Missing or unclosed frontmatter is an error to report, not an inbox entry. Newest first is `number` descending; every file is read, so there is no page to miss.
- **Read** — the file is the whole issue: one read, and no comment stream.
- **Authorship** — the push that brought it in: `git log --follow --format='%H %an' -- "$f"` is the record, and a revision committed on a branch of this repo came through someone with write access. **That record covers the committed text only.** The run assesses the working copy, so it first checks that the working copy _is_ the committed text — `entry_committed` below. A tracked file with an edit, staged or not, and an **untracked** file prove nothing about who wrote what is there: assess them, and the route is adoption, with the reason (uncommitted edits, or a file never committed).
- **Run account** — none; the entry is a region of the file, found by its markers.
- **Earlier assessment** — the file's **trailing entry**: `entry_region` below. One opening marker line, one end marker line, the end marker the last non-blank line of the file, a blank line before the opening one, and no other line anywhere in the file that mentions either marker. Any other arrangement — an opening marker with no end, a paired example in a code block, a marker mentioned in prose, two entries — is **ambiguous**: the issue is assessed and reported, nothing is written to its file, and the report names the file and says why.
- **The revision** — the hash in **The revision an assessment is bound to** (`REFERENCE.md`) with an empty title and the file **without its trailing entry** as the body (`entry_body`): the title lives in the file, and writing the entry does not change the revision it records.
- **Duplicates** — `grep -rilE` over the store for the key terms, dropping the issue's own path; **already solved** — `git log --since`, with "filed" read as the file's first commit (`git log --diff-filter=A --format=%aI --follow -- "$f" | tail -1`). An empty result means the file was never committed: the check is vacuous, not failed.

## Writing the entry

The entry is the last thing in the file. A new one is **appended after every original byte** — the file is copied, never re-printed line by line, and a missing final newline gets one so the marker starts a line. An earlier one is replaced only where `entry_region` found it: everything above it is kept as it stands, so the frontmatter (`state` and `labels` with it) stays byte-identical by construction. Where the markers are ambiguous nothing is written.

```sh
# local-entry:begin
# Needs `revision` from REFERENCE.md. Paths are relative to the main working tree's root.

# entry_region <file>: prints "<first> <last>", the lines of the file's trailing entry, or
# nothing when it has none. Exit 3: marker lines in any other arrangement — write nothing.
entry_region() {
  awk '
    /triage-inbox:(assessment|end)/ { marks++ }
    /^<!-- triage-inbox:assessment rev=[0-9a-f]+ -->$/ {
      opens++; first = NR; sep = (NR > 1 && prev ~ /^[[:space:]]*$/)
    }
    /^<!-- triage-inbox:end -->$/ { ends++; last = NR }
    /[^[:space:]]/ { content = NR }
    { prev = $0 }
    END {
      if (marks == 0) exit 0
      if (marks == 2 && opens == 1 && ends == 1 && sep && first < last && last == content) {
        print first, last; exit 0
      }
      exit 3
    }' "$1"
}

# entry_body <file>: the file without its trailing entry — what the revision is computed over.
entry_body() {
  region=$(entry_region "$1") || return 3
  if [ -z "$region" ]; then cat "$1"; else head -n "$((${region%% *} - 1))" "$1"; fi
}

# write_entry <file> <entry>: 0 written · 2 the entry is not one well-formed region ·
# 3 ambiguous markers in the file. Temp-and-mv: a crash leaves the old file or the new one.
write_entry() {
  printf '%s\n' "$2" | awk '
    NR == 1 && !/^<!-- triage-inbox:assessment rev=[0-9a-f]+ -->$/ { bad = 1 }
    /triage-inbox:(assessment|end)/ { marks++ }
    { last = $0 }
    END { exit !(!bad && marks == 2 && last == "<!-- triage-inbox:end -->") }' || return 2
  region=$(entry_region "$1") || return 3
  cp -p "$1" "$1.tmp" || return 1
  if [ -z "$region" ]; then
    [ -s "$1.tmp" ] && [ "$(tail -c 1 "$1.tmp" | wc -l | tr -d ' ')" = 0 ] && printf '\n' >> "$1.tmp"
    printf '\n%s\n' "$2" >> "$1.tmp" || { rm -f "$1.tmp"; return 1; }
  else
    { head -n "$((${region%% *} - 1))" "$1" && printf '%s\n' "$2"; } > "$1.tmp" || { rm -f "$1.tmp"; return 1; }
  fi
  mv "$1.tmp" "$1"
}

# entry_committed <file>: 0 the text assessed is the text committed at HEAD · 1 it is not —
# an edit, staged or not, or a file never committed. The entry itself is left out of both.
entry_committed() {
  tmp=$(mktemp) || return 1
  if git show "HEAD:./$1" > "$tmp" 2>/dev/null && a=$(entry_body "$1") && b=$(entry_body "$tmp"); then
    rm -f "$tmp"
    [ "$(revision '' "$a")" = "$(revision '' "$b")" ]
  else
    rm -f "$tmp"
    return 1
  fi
}
# local-entry:end
```

The new entry is checked too: it has to be one well-formed region on its own, opening with the marker and ending with `<!-- triage-inbox:end -->`, or the next run could not find it again. An issue whose own text ends in a complete, well-formed entry cannot be told apart from one this skill wrote; it is replaced like one, and since the edit is uncommitted, `git` restores it.

**It is a working-tree edit, and this skill does not commit it.** The report names each path and says the entry is uncommitted; the repo commits it with whatever else it is committing. Write only while the main tree is on `pr.base` — an entry written while it sits on another branch lands in that branch's copy.
