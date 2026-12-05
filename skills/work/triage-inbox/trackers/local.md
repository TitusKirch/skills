# Tracker — local (files)

The **local files** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The issues are **committed markdown files** — `<dir>/NNNN-slug.md`, `<dir>` from `work.local.dir` falling back to `issue.local.dir` and then `.agents/issues`, in the **main working tree**. The layout and frontmatter are the ones `implement-issue`'s `trackers/local.md` states; a per-issue worktree's copy is a checkout artifact this skill neither reads nor writes.

- **Inbox** — every file whose top-level frontmatter `state` is absent, empty or `null` (a freshly filed issue carries no `state:` line). Parse only the opening frontmatter, never a whole-file `grep`: a code example in the body must not decide anything. Missing or unclosed frontmatter is an error to report, not an inbox entry. Newest first is `number` descending; every file is read each run, so the inbox is one page with no cursor, and covered files cost no slot.
- **Read** — the file is the whole issue: one read, and no comment stream.
- **Authorship** — the push that brought it in: `git log --follow --format='%H %an' -- "$f"` is the record, and a revision committed on a branch of this repo came through someone with write access. **That record covers the committed text only.** The run assesses the working copy, so it first checks that the working copy _is_ the committed text — `entry_committed` below. A tracked file with an edit, staged or not, and an **untracked** file prove nothing about who wrote what is there: assess them, and the route is adoption, with the reason (uncommitted edits, or a file never committed).
- **Run account** — none; the entry is a region of the file, found by its markers.
- **Earlier assessment** — the file's **trailing entry that this clone wrote**: `own_region` below. Structurally the trailing entry is `entry_region`: one opening marker line, one end marker line, the end marker the last non-blank line of the file, a blank line before the opening one, and no other line anywhere in the file that mentions either marker. And it is this skill's only where the [ledger](../REFERENCE.md#the-ledger) holds a `written` line for exactly those lines in this file — the file itself cannot say who typed a complete entry, and an issue about this skill may well end with an example of one. Any other arrangement — an opening marker with no end, a paired example in a code block, a marker mentioned in prose, two entries, a complete trailing entry the ledger does not name — is **ambiguous**: the issue is assessed and reported, nothing is written to its file, the report names the file and says why, and the ledger records it `unwritable` at its revision, so the next run does not take it again until the file changes.
- **The revision** — the hash in **The revision an assessment is bound to** (`REFERENCE.md`) with an empty title, the file **without the entry this clone wrote** as the body (`entry_body`; with no such entry, the whole file, an author's example included), and `local_anchor` as the anchor — the commit that last changed that text. Writing or committing the entry does not move either; an edit committed and later reverted does. **Git records committed edits only**: where the text assessed is not the text at `HEAD` — a tracked file with staged or unstaged edits, or a file never committed — an edit made and undone in the working copy leaves no trace, so the anchor is `unknown` and the route is the fresh adoption that rule states. The commit anchor stays for committed text.
- **Duplicates** — `grep -rilE` over the store for the key terms, dropping the issue's own path; **already solved** — `git log --since`, with "filed" read as the file's first commit (`git log --diff-filter=A --format=%aI --follow -- "$f" | tail -1`). An empty result means the file was never committed: the check is vacuous, not failed.

## Writing the entry

The entry is the last thing in the file. A new one is **appended after every original byte** — the file is copied, never re-printed line by line, and a missing final newline gets one so the marker starts a line. An earlier one is replaced only where `own_region` found it — the trailing entry, recorded in the ledger as this clone's: everything above it is kept as it stands, so the frontmatter (`state` and `labels` with it) stays byte-identical by construction. Every write records the entry it wrote. Where the markers are ambiguous, or the trailing entry is not one this clone wrote, nothing is written.

```sh
# local-entry:begin
# Needs the revision and ledger recipes from REFERENCE.md. Paths are relative to the main
# working tree's root, which is the directory these run in.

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

# entry_hash <file> <first> <last>: the hash an entry is recorded under in the ledger.
entry_hash() { sed -n "$2,$3p" "$1" | hash256 | cut -c1-12; }

# own_region <file> [<ref>]: prints "<first> <last>" of the trailing entry this clone wrote, or
# nothing when the file has no marker at all. Exit 3: markers in any other arrangement, or a
# trailing entry the ledger does not record as written to <ref> (default: <file>) — as far as
# anyone can show, the author's text. <ref> lets a copy of the file be judged as the file.
own_region() {
  or_r=$(entry_region "$1") || return 3
  [ -n "$or_r" ] || return 0
  l=$(ledger_file) && [ -f "$l" ] || return 3
  # "<first> <last>" splits into the two line numbers on purpose.
  or_h=$(entry_hash "$1" $or_r)
  awk -F '\t' -v r="${2:-$1}" -v h="$or_h" '
    $1 == "local" && $2 == r && $3 == h && $4 == "written" { hit = 1 } END { exit !hit }' "$l" ||
    return 3
  printf '%s\n' "$or_r"
}

# entry_body <file> [<ref>]: the file without the entry this clone wrote — what the revision is
# computed over. With no such entry, the whole file.
entry_body() {
  if eb_r=$(own_region "$1" "$2") && [ -n "$eb_r" ]; then
    head -n "$((${eb_r%% *} - 1))" "$1"
  else
    cat "$1"
  fi
}

# write_entry <file> <entry>: 0 written and recorded · 2 the entry is not one well-formed
# region · 3 nowhere this skill may write. Temp-and-mv: a crash leaves the old file or the new.
write_entry() {
  printf '%s\n' "$2" | awk '
    NR == 1 && !/^<!-- triage-inbox:assessment rev=[0-9a-f]+ -->$/ { bad = 1 }
    /triage-inbox:(assessment|end)/ { marks++ }
    { last = $0 }
    END { exit !(!bad && marks == 2 && last == "<!-- triage-inbox:end -->") }' || return 2
  we_r=$(own_region "$1") || return 3
  cp -p "$1" "$1.tmp" || return 1
  if [ -z "$we_r" ]; then
    [ -s "$1.tmp" ] && [ "$(tail -c 1 "$1.tmp" | wc -l | tr -d ' ')" = 0 ] && printf '\n' >> "$1.tmp"
    printf '\n%s\n' "$2" >> "$1.tmp" || { rm -f "$1.tmp"; return 1; }
  else
    { head -n "$((${we_r%% *} - 1))" "$1" && printf '%s\n' "$2"; } > "$1.tmp" || { rm -f "$1.tmp"; return 1; }
  fi
  mv "$1.tmp" "$1" || return 1
  we_r=$(entry_region "$1") && [ -n "$we_r" ] || return 1
  ledger_add local "$1" "$(entry_hash "$1" $we_r)" written
}

# entry_committed <file>: 0 the text assessed is, byte for byte, the text committed at HEAD ·
# 1 it is not — an edit, staged or not, or a file never committed. The entry this clone wrote
# is left out of both, and so are the empty lines at the very end.
entry_committed() {
  ec_tmp=$(mktemp) || return 1
  ec_a=$(mktemp) || { rm -f "$ec_tmp"; return 1; }
  ec_s=1
  if git show "HEAD:./$1" > "$ec_tmp" 2>/dev/null; then
    entry_body "$1" | trim_end > "$ec_a"
    entry_body "$ec_tmp" "$1" | trim_end | cmp -s "$ec_a" - && ec_s=0
  fi
  rm -f "$ec_tmp" "$ec_a"
  return "$ec_s"
}

# local_anchor <file>: the commit that last changed the file's text, the entry this clone wrote
# left out — the edit an adoption is bound to. `unknown` wherever the text assessed is not the
# text committed at HEAD — an edit, staged or not, or a file never committed: Git keeps no
# record of an uncommitted edit, so nothing tells an edit undone from no edit at all.
local_anchor() {
  entry_committed "$1" || { printf 'unknown\n'; return 0; }
  la_at= la_hash=
  for la_c in $(git log --format=%H -- "$1"); do
    la_tmp=$(mktemp) || return 1
    if git show "$la_c:./$1" > "$la_tmp" 2>/dev/null; then
      la_h=$(entry_body "$la_tmp" "$1" | trim_end | hash256 | cut -c1-12)
    else
      la_h=gone
    fi
    rm -f "$la_tmp"
    [ -z "$la_at" ] || [ "$la_h" = "$la_hash" ] || break
    la_at=$la_c la_hash=$la_h
  done
  printf '%s\n' "$la_at"
}
# local-entry:end
```

The new entry is checked too: it has to be one well-formed region on its own, opening with the marker and ending with `<!-- triage-inbox:end -->`, or the next run could not find it again.

**An issue whose own text ends in a complete entry is the author's.** The ledger names every entry this clone wrote, by the hash of its lines; a trailing entry it does not name — an example typed into the issue, an entry another clone wrote, one written before the ledger was cleared — is never replaced. Nothing is written to that file, and the report names it, so a person can move the example or remove the stale entry. Recovering it from `git` is not a plan: an uncommitted addition has no copy there.

**It is a working-tree edit, and this skill does not commit it.** The report names each path and says the entry is uncommitted; the repo commits it with whatever else it is committing. Write only while the main tree is on `pr.base` — an entry written while it sits on another branch lands in that branch's copy.
