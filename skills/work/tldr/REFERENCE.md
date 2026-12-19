# tldr — Reference

Mechanics for the [`tldr`](SKILL.md) skill. No tracker, no forge, no file: the output is a message, and the only thing it reads besides the conversation is the repo's own git state.

## Principle

> **The frame is fixed so the content can vary.** The first section and the last are the same every run; only the middle is named for what it carries. A reader who has seen one summary knows where to look in the next — which is the entire value, and the thing a per-run "sensible structure" destroys.

## Config

**None.** `tldr` owns no section in `.tituskirch-skills.json`; it reads only the shared root `language`, which decides the prose and the heading names. Precedent: `handoff` and `update-deps` own no section either — and here there is nothing left for a repo to vary, because the frame is deliberately not negotiable: a `tldr.*` section could only ever be empty, and adding one later is additive while removing one is a break.

<skills-config>

### Reading the config

The consuming repo may commit `.tituskirch-skills.json` at its root. With no file, use detection and defaults. An explicitly named profile must exist. [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) defines the keys and defaults.

Read through [`templates/resolve-config.sh`](templates/resolve-config.sh). It checks its bundled interface, applies the profile and resolves the config layers.

Before config or writes, run `sh "$skill/templates/check-dependencies.sh" "$skill"` with any other active client skill roots as repeatable `--scope <root>` arguments. Stop on failure. Keep the output in memory and use its provider paths. Repeat with `--recheck "$bindings"` before a dependent action. For an enabled optional call add `--optional <name-or-config-key>` and, for an explicit setting, `--candidate "$value"`. Unavailable optional branches take the stated fallback. Disabled branches need no check.

```sh
# Use the directory the skill was loaded from.
skill=/absolute/path/to/this/skill

# The whole config as JSON, the `$resolved` other recipes read. Empty: no config file.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key with its documented default, and whether a human is there: true or false.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **A non-zero exit stops the run.** Report the script's message: what is wrong and what fixes it. Carrying on with `{}` would pass the defaults off as the repo's settings.
- **`--get` tells "off" from "absent".** It prints `false` for a key set to `false`, and the default only for an absent or `null` one; where a skill gives `null` a meaning of its own, use the recipe it brings. An array prints one entry per line.
- **Resolve into a variable, then use it.** Never let a substitution reach a command flag directly: some tools ignore an empty value instead of matching nothing.
- **Name the private layers a plan relies on.** `--explain` prints which layer and profile set each key, and in `selectedBy` what selected the profile, never a value. Where a value or the profile a plan acts on came from the `global` or `local` file, the plan says so. Never dump the private files.
- **Snippets are POSIX `sh`**: no `[[ ]]`, no arrays, no `<<<`, nothing that differs between GNU and BSD coreutils.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended, an action that leaves the machine** needs a **standing approval** covering that action, its target and its scope; `attended: false` is none. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly those. A merge into the default branch and a release are **never** covered, even where a config key would make them without asking, so read the target an action actually has — a request's own base, not the expected one — before taking it.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Scope

Three scopes, one per invocation. They differ only in **how far back the read goes**; everything after that is identical.

| Scope                      | Boundary                                                  | Typical request                                         |
| :------------------------- | :-------------------------------------------------------- | :------------------------------------------------------ |
| **the last answer**        | the immediately preceding response, and nothing before it | "tldr", "shorter", "recap that", "kurzfassung"          |
| **the task just finished** | from where the current task started to now                | "summarise what you just did", "what changed"           |
| **the whole session**      | everything since the session began                        | "summarise this session", "was haben wir heute gemacht" |

- **A bare request is the last answer.** It is the cheapest of the three and the most common form the request takes.
- **An inferred scope is named**, in the opening clause of the lead section — "Over the last answer: …". A stated scope needs no such line.
- **A scope is never widened to fill the frame.** A one-line answer summarised at "last answer" scope produces a one-line `## TL;DR` and nothing else; reaching back into the session for more material answers a question nobody asked.

## The section frame

| Position   | Section                  | Holds                                                                            |
| :--------- | :----------------------- | :------------------------------------------------------------------------------- |
| **first**  | `TL;DR`                  | the answer in one to three sentences — what happened, and whether it is finished |
| **middle** | `Changes` · `Verified`   | **work**: what the tree/history now says; what was run and what it returned      |
| **middle** | `Key points` · `Caveats` | **text or an answer**: the claims that matter; where they do not hold            |
| **last**   | `Open`                   | unfinished, undecided, or waiting on a person                                    |

**The middle is chosen by subject, not by scope.** A session that both did work and answered questions takes the sections it has content for — `Changes`, `Verified` and `Caveats` in one summary is a correct result, not a mixed metaphor. What never varies is that `TL;DR` opens and `Open` closes.

**An empty section is dropped.** Not `None.`, not `n/a`, not a heading with a dash under it — the same rule the `issue` skill applies to its own default body structure. A summary of a clean, finished task is legitimately two sections long.

**`Verified` is the section that can lie.** It holds what was actually run and what it returned — a command and its result. A check that was skipped, deferred, or assumed does not belong there; if it matters, it is an entry under `Open` ("the suite has not been run since the last edit"). Nothing else in the frame carries this risk, because nothing else in the frame makes a claim about a machine.

**`Open` is last and stays its own section.** It is the part a reader scrolls to, and folding it into the lead is how "still open" becomes invisible. Nothing open → the section is dropped, and its absence says the same thing far more credibly than an `## Open` reading "nothing".

### Language

Headings are written in the resolved output `language`, so a German run reads:

```markdown
## TL;DR

## Änderungen

## Offen
```

**The frame is positional, not lexical.** What must not move is that the lead comes first, the named middle second, and the open items last. The English words above are the reference spelling, not the contract — a repo running in German gets German headings, and a translation that keeps the order keeps the frame.

## Content source

| Subject                              | Read                                                          |
| :----------------------------------- | :------------------------------------------------------------ |
| **work performed**                   | the conversation **plus** `git status`, `git log`, `git diff` |
| **an explanation, a decision, text** | the conversation alone — no git command is run                |

**Why git is not optional for work.** A summary assembled from recollection alone goes quietly incomplete after a context compaction: the transcript is compressed away and nothing announces that it was. The working tree and the history are not compacted, so reading them is what keeps `Changes` a report rather than a memory. `handoff` and `pull-request` draw on the repo for the same reason.

**Where the two disagree, the repo wins** — and the disagreement is itself worth a line. A change the conversation describes that the tree does not have is the single most useful thing a summary can surface.

**Outside a repo**, or where the git commands fail, say so in one clause and summarise from the conversation. A summary that silently drops to recollection is the failure this rule exists to prevent.

**Read-only, always.** `git status`, `git log`, `git diff` and `git rev-parse` are the whole vocabulary. **Pre-approved are only the reads that cannot write**: `git --no-optional-locks status` (a plain `git status` refreshes the index's stat cache, which is a write to `.git/index`), `git rev-parse`, and `git diff --stat` as that one exact command. `git log` and any other `git diff` ask — both take `--output=<file>` and write there, and a skill that writes nothing pre-approves nothing that can. This skill runs no build, no test and no formatter — a `Verified` section reports what the session already ran, it does not run anything to fill itself.

## Relationship to the siblings

| Skill           | Relationship                                                                                                                                                                                                                                                                                        |
| :-------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `handoff`       | **Different reader, different artifact.** A handoff is a **committed document** written for **another agent** to continue from, and it is deleted when the work lands. A summary is **terminal text** for the **human in this session**, and nothing outlives the message. Neither calls the other. |
| `pull-request`  | **Different input.** A PR body is composed from a **branch's commits** and lands on the forge. A summary covers a scope of the **conversation**, most of which never becomes a commit, and lands nowhere.                                                                                           |
| `atomic-commit` | **Adjacent, not overlapping.** Both read the working diff; one turns it into commits, the other into prose a person reads once. A summary never commits, and a commit message is not a summary of the session.                                                                                      |
