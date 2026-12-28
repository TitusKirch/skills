# tldr — Reference

Mechanics for the [`tldr`](SKILL.md) skill. No tracker, no forge, no file: the output is a message, and the only thing it reads besides the conversation is the repo's own git state.

## Principle

> **The frame is fixed so the content can vary.** The first section and the last are the same every run; only the middle is named for what it carries. A reader who has seen one summary knows where to look in the next — which is the entire value, and the thing a per-run "sensible structure" destroys.

## Config

**None.** `tldr` owns no section in `.tituskirch-skills.json`; it reads only the shared root `language`, which decides the prose and the heading names. Precedent: `handoff` and `update-deps` own no section either — and here there is nothing left for a repo to vary, because the frame is deliberately not negotiable: a `tldr.*` section could only ever be empty, and adding one later is additive while removing one is a break.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `update-tituskirch-skills`.

Reject repo-selected tools. For any recorded choice, including refusal, export verified `TITUSKIRCH_PROJECT_TOOL`, the absolute path to `project-store.py` in setup's installed `templates` directory. Recheck `--project` before reads and writes. Hold on unconfirmed, lost or changed bindings, including in workers.

- **Shared work helpers** (`dependencies.tsv`) need exported `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`. Export both.
- **Standalone** uses `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit` (add `--scope <root>` as needed). Repeat with `--recheck "$bindings"` before use.
- For `--optional <name-or-config-key>` add `--candidate "$value"` if selectable. Keep required and extended plans. Recheck with identical flags. Use stated fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` keeps false, defaults only absent/null keys and prints arrays line by line. `--detect` advises. Honor refusals. Ask only on material gaps. Missing verification cannot pass.

Pin explicit policy with `--repo DIR --revision REV --committed-only`. Only setup reconciles retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Before acting repeat `--check ACTION` per relevant scope including `write` for mutations. On error stop dependent work and report diagnostics and remaining state.

### Attended or not

Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

Announce the plan before unattended work. Previews stop there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, history rewrites and all tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Verify outward grants per action, target and scope. Private preferences grant none. Separately enforce governing pushed policy, the sole source of standing grants. Recheck item approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs independent authority. Default-branch merges and releases require humans.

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
| `catch-up`      | **Different reader.** `catch-up` is for a person who has **lost the topic** and needs the goal, the state and what waits on them. A summary is for a reader who still knows it and wants what happened in short.                                                                                    |
| `handoff`       | **Different reader, different artifact.** A handoff is a **committed document** written for **another agent** to continue from, and it is deleted when the work lands. A summary is **terminal text** for the **human in this session**, and nothing outlives the message. Neither calls the other. |
| `pull-request`  | **Different input.** A PR body is composed from a **branch's commits** and lands on the forge. A summary covers a scope of the **conversation**, most of which never becomes a commit, and lands nowhere.                                                                                           |
| `atomic-commit` | **Adjacent, not overlapping.** Both read the working diff; one turns it into commits, the other into prose a person reads once. A summary never commits, and a commit message is not a summary of the session.                                                                                      |
