# sync-template — Design

**Let git merge and the skill judge.** The decision record behind `sync-template`: the "why", kept for a human. [REFERENCE.md](REFERENCE.md) holds the "how", and nothing in the skill points here.

## Context

Repositories generated from the `TitusKirch/scaffold` GitHub template drift from it: every later template change had to be carried into each repo by hand, and not every change fits every repo. The issue that specified the skill settled its shape — one integration that merges nothing itself, held to a checked minimum version, adoption on stated facts only, committed per-decision deviations, a standalone first release — and then settled the tool: `scaffold` has no Copier configuration and no updater, so the sync is plain git between two of its release tags. What it left to the implementation is recorded here.

## Decision

- **Category `repo/`, name `sync-template`.** It changes the repo it runs in, beside `update-deps` and `write-gitignore`; the verb-noun name matches theirs.
- **Git is the integration, held to a checked minimum version.** `git diff` between the recorded tag and the target names the change, `git merge-file` merges each item three-way against the repo's own file. The same split `write-gitignore` keeps with its CLI: the tool owns the mechanics, the skill the verdict. The tags select the template content and pin nothing about the tool. The issue settled "version-pinned" as that floor: Git 2.31, read before the plan, like `write-gitignore`'s floor for its CLI. A lower or unreadable version stops the run, and any newer Git, a new major release included, is accepted. Git is the user's own system tool, and an exact version or an upper bound would refuse machines for no behaviour the skill needs.
- **The template's `.tituskirch-skills.json` is handed over, never merged.** The record is the only part of that file this skill writes, so the template's change to the rest of it goes to `tituskirch-skills-config` as a follow-up the report names.
- **The template lives in a bare clone under the git common dir.** Fetching its tags into the consuming repo would add a foreign history, tags and objects to every repo synced. A clone of its own keeps the consuming repo's refs untouched and is disposable, like every other cache these skills keep there.
- **The record is a section of `.tituskirch-skills.json`.** The issue asked for a committed, schema-checked record in the repo. That file is already the committed per-repo record these skills share, and `tituskirch-skills.schema.json` already checks it, so the record reuses both instead of adding a second file and a second schema. It is written by this skill alone and never placed in a profile, like `featuresOffered`.
- **An item is a template path.** It is what git's change set names and what a human recognises in a plan. A finer grain — a hunk — would not survive the next template change, which rewrites the hunks around it.
- **A held deviation is raised again when in doubt.** "Materially changes" is judged against the recorded reason. The two failure modes are unequal: raising a held item costs one line in a plan, holding a change the repo needed is the silent drift the skill exists to end.
- **The tag advances last, and only whole.** An outstanding conflict leaves the baseline in place, so the next run computes the same change again and what was applied shows as already in. A partially advanced baseline would lose the outstanding change for good. An incomplete adoption records the stated tag, so the record always carries one and the next run resumes from it.
- **Each preview owns its run directory and applies only while the repo matches it.** The common dir is shared by every worktree, and a plan is confirmed against what the human read. A shared directory, or a write over a file edited since the preview, would apply something nobody confirmed. The repo's side is read once and the check is taken from that same copy — content, file type and executable bit — because a second read of the live file can see an edit the merge never saw.
- **"Already in" is claimed only where the run can show it.** A renamed item whose content did not change gives the merge nothing to compare, so any file at the new path would pass a merge-based check. Only the template's own version there counts; anything else is the human's.
- **Equal means the whole entry, and links are never merged.** Two files with the same bytes but another executable bit check out differently, so the mode is part of equality. A link is compared by its link text: merging reads through it, and a relative link copied into the run directory points nowhere. A link set against a regular file is a type conflict for the human.
- **Nothing goes through a linked parent, and a write keeps the file's access bits.** A repo can link a directory to files it shares with others; a write under that link changes the shared files, which the plan never names, so such a path is the human's. A regular file is written in place and only its executable bit is set or cleared, because replacing it would hand it the umask's permissions and widen a file the repo kept private.

## Consequences

- A repo is adopted once, by a human who knows the tag it came from; a repo whose origin nobody knows cannot be synced, by design.
- The sync needs network access to the template once per run, for the fetch.
- Moving the skill into `maintain-repo`'s pass is a separate change, once its place in the order and its behaviour on conflicts are agreed.
