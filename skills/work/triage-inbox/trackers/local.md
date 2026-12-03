# Tracker — local (files)

The **local files** branch of `triage-inbox` — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `local`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

The issues are **committed markdown files** — `<dir>/NNNN-slug.md`, `<dir>` from `work.local.dir` falling back to `issue.local.dir` and then `.agents/issues`, in the **main working tree**. The layout and frontmatter are the ones `work-implement`'s `trackers/local.md` states; a per-issue worktree's copy is a checkout artifact this skill neither reads nor writes.

- **Inbox** — every file whose top-level frontmatter `state` is absent, empty or `null` (a freshly filed issue carries no `state:` line). Parse only the opening frontmatter, never a whole-file `grep`: a code example in the body must not decide anything. Missing or unclosed frontmatter is an error to report, not an inbox entry. Newest first is `number` descending.
- **Read** — the file is the whole issue: one read, and no comment stream.
- **Authorship** — the push that brought it in: `git log --follow --format='%H %an' -- "$f"` is the record, and a revision committed on a branch of this repo came through someone with write access. An **untracked** file proves nothing about who wrote it: assess it, and the route is adoption.
- **Run account** — none; the entry is a region of the file, found by its markers.
- **Earlier assessment** — the region between `<!-- triage-inbox:assessment rev=<rev> -->` and `<!-- triage-inbox:end -->`. There is exactly one such region or none; two is an error to report, never one to pick from.
- **The revision** — the hash in **The revision an assessment is bound to** (`REFERENCE.md`) over the file **with that region removed**, so writing the entry does not change the revision it records.
- **Duplicates** — `grep -rilE` over the store for the key terms, dropping the issue's own path; **already solved** — `git log --since`, with "filed" read as the file's first commit (`git log --diff-filter=A --format=%aI --follow -- "$f" | tail -1`). An empty result means the file was never committed: the check is vacuous, not failed.

## Writing the entry

The entry is the last thing in the file. A new one is appended; an earlier one is replaced region for region — nothing above the region is rewritten, so the frontmatter (`state` and `labels` with it) stays byte-identical by construction:

```sh
# $entry opens with the marker line and ends with <!-- triage-inbox:end -->.
# temp-and-mv: a crash leaves the old file or the new one, never half an entry.
awk '/^<!-- triage-inbox:assessment rev=/{skip=1} !skip{print} /^<!-- triage-inbox:end -->$/{skip=0}' "$f" > "$f.tmp" &&
  printf '\n%s\n' "$entry" >> "$f.tmp" && mv "$f.tmp" "$f"
```

**It is a working-tree edit, and this skill does not commit it.** The report names each path and says the entry is uncommitted; the repo commits it with whatever else it is committing. Write only while the main tree is on `pr.base` — an entry written while it sits on another branch lands in that branch's copy.
