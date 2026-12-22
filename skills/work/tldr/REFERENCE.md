# tldr — Reference

Mechanics for the [`tldr`](SKILL.md) skill. No tracker, no forge, no file: the output is a message, and the only thing it reads besides the conversation is the repo's own git state.

## Principle

> **The frame is fixed so the content can vary.** The first section and the last are the same every run; only the middle is named for what it carries. A reader who has seen one summary knows where to look in the next — which is the entire value, and the thing a per-run "sensible structure" destroys.

## Config

**None.** `tldr` owns no section in `.tituskirch-skills.json`; it reads only the shared root `language`, which decides the prose and the heading names. Precedent: `handoff` and `update-deps` own no section either — and here there is nothing left for a repo to vary, because the frame is deliberately not negotiable: a `tldr.*` section could only ever be empty, and adding one later is additive while removing one is a break.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD. Use the [schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Recheck the binding before reads and writes.

- **Shared work helpers** in `dependencies.tsv`: export `TITUSKIRCH_RUNTIME_SCOPES` with any additional registry roots, one absolute path per line. Set `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit` and export it with the scopes across commands. Report state left by a failed recheck.
- **Standalone**: save bindings from `sh "$skill/templates/check-dependencies.sh" "$skill"` (add `--scope <root>` as needed). Stop on failure. Run `--recheck "$bindings"` before using paths.
- **Enabled optional calls**: use `--optional <name-or-config-key>` and, for selectable providers, `--candidate "$value"`. Keep the required and extended plans. Use the same options on recheck and the stated fallback if unavailable.

```sh
# Use the directory the skill was loaded from.
skill=/absolute/path/to/this/skill

# Resolve all keys as JSON.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key and the attendance setting.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **Non-zero exit** stops dependent work. Report the diagnostic.
- **`--get`** preserves `false`, defaults only on absent or null, and prints array entries line by line.
- `--detect` reports values, sources and unresolved choices. Respect explicit refusals. Treat detection as advice. Ask only about material uncertainty. Missing verification cannot pass.
- `--explain` shows sources and holds. Use `--repo DIR` for clone context, `--revision REV` to pin a commit and `--committed-only` for its explicit decisions. Only setup decodes legacy files with `--document`.
- Before acting, repeat `--check ACTION` for each relevant hold scope (`work`, `launch`, `review`, `refine`, `labels`, `maintenance`, `release`, `merge`, `triage`, `verify`, `prune`, `docs` and `write` for mutations). Report any stop. Resolve retired decisions with setup.

### Attended or not

Use `TITUSKIRCH_SKILLS_UNATTENDED=1` only on explicit instruction. Pass it to workers, retries and continuations. CI grants nothing. Unset `TITUSKIRCH_SKILLS_PROFILE` and reconcile old settings before resuming.

Without an operator, report questions and skip unapproved actions. Unattended, announce the plan before proceeding on this entire allowlist within requested scope only.

- Scoped working-tree edits Git can restore and dependency-file updates.
- Staging and committing the named changes after showing the plan.

A preview stops at the plan. Ref deletion, destructive changes, history rewrites, foreign staged or shared work, ambiguous scope and tracker writes (including local files) are outside that list.

For outward actions require a verified grant for this action, target and scope. Check standing grants only in the governing pushed commit. Revalidate each item approval against destination and revision before its push and handoff. No personal grant transfers. Default-branch merges and releases always require a human. Report skips without queuing writes. Escalate only with independent authority.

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
