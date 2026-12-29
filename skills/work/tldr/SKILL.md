---
name: tldr
metadata:
  summary: Summarises the last answer, the task just finished, or the whole session into a fixed section order.
description: Summarises what just happened into a fixed section order — a TL;DR first, a middle named for what it carries, open items last — over one scope taken from the request, either the last answer, the task just finished, or the whole session. Reads the conversation, and the repo's own git state whenever the subject is work performed, so what changed is evidenced rather than remembered. Prints terminal text, writes no file, and never turns into a mode that reformats later answers. Use when the user wants a summary, recap, digest or overview of what happened, asks what changed or what is still open, or says things like "tldr", "summarise this session", "recap that", "give me the short version", "fasse das zusammen", "kurzfassung", "was ist offen".
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash(git --no-optional-locks status:*)
  - Bash(git diff --stat)
  - Bash(git rev-parse:*)
---

# tldr

Answer **"what actually happened, and what is still open?"** in a shape that is the same every time, so a reader who has seen one summary can skim the next.

## Workflow

### 1. Fix the scope

Three scopes, and the request picks one. They differ only in how far back the read goes:

| The request                                                                     | Scope                      | What is summarised                                            |
| :------------------------------------------------------------------------------ | :------------------------- | :------------------------------------------------------------ |
| "tldr", "shorter", "recap that", "kurzfassung"                                  | **the last answer**        | the immediately preceding response, nothing before it         |
| "summarise what you just did", "what changed"                                   | **the task just finished** | the work of the current task, from where it started until now |
| "summarise this session", "what did we do today", "was haben wir heute gemacht" | **the whole session**      | everything since the session began                            |

- **A bare "tldr" is the last answer**, the most common form of the request.
- **Name the scope when it was inferred rather than stated**, in the opening clause of the lead section: "Over the last answer: …".
- **Never widen the scope** to make a thin summary look fuller. A one-line answer gets a one-line `## TL;DR` and nothing else.

### 2. Gather what the sections will hold

Statements come from the conversation — but **as soon as the subject is work performed, read the repo** too, so the changes are evidenced rather than remembered. A compaction leaves gaps in the conversation that nothing announces:

```sh
git --no-optional-locks status --short   # what is uncommitted; reads without refreshing the index
git diff --stat   # the shape of it
git log --oneline <start>..HEAD   # what landed during the scope
```

`<start>` is the commit the scope began at. Only the time known → `git log --oneline --since=<time>`; neither → say so.

- **Where the two disagree, the repo wins**, and the disagreement is worth a line of its own.
- **Nothing performed** (summarising an explanation, a decision, a piece of text) → the conversation is the whole source, and no git command is run.
- **No repo, or git fails** → say so in one clause and summarise from the conversation.
- **Read only.** `git status`, `git log`, `git diff` and `git rev-parse` are the whole vocabulary, with no tracker and no forge. This skill runs no build, no test and no formatter, not even to fill `## Verified`, and changes nothing.

### 3. Write the sections

The **first and last sections are always the same; the middle is named for what it carries**:

| Position                      | Section         | Holds                                                                           |
| :---------------------------- | :-------------- | :------------------------------------------------------------------------------ |
| first                         | `## TL;DR`      | the answer in one to three sentences: what happened, and whether it is finished |
| middle, for work              | `## Changes`    | what the tree and the history now say                                           |
|                               | `## Verified`   | what was actually run and what it returned                                      |
| middle, for text or an answer | `## Key points` | the claims that matter                                                          |
|                               | `## Caveats`    | where they do not hold                                                          |
| last                          | `## Open`       | what is unfinished, undecided, or waiting on a person                           |

- **The subject picks the middle, not the scope.** A session that did work and answered questions takes every middle section it has content for.
- **A section with no content is dropped**, never filled with "none", "n/a" or a restatement of the lead. Two sections are enough for a clean, finished task.
- **`## Verified` never holds a check that was skipped, deferred or assumed**, and never "should pass". If it matters, it goes under `## Open`.
- **`## Open` is never merged into the lead.** It is the section a reader scrolls to.
- **Heading names follow the [output language](REFERENCE.md#config)**: a German run reads `## Änderungen` / `## Offen`. The positions and their order are fixed, not the English wording.

<skills-plan>

## Presenting the plan

Whatever this skill puts in front of a human to decide on — a plan, a preview, a candidate list, a
findings report — is read **once, in a terminal**, so **every part of it renders on arrival**.

- **Never fold it behind a control.** A terminal cannot open `<details>`/`<summary>`, a tab or a
  "show more": only the summary line prints, and the human confirms a plan whose body never
  reached them.
- **Shorten instead of hiding.** Show every item that needs a decision, each with a visible id and
  its effect. Group the rest by something the reader already thinks in (kind, verdict, ecosystem)
  with a count and a reason, and name the command that shows them in full.
- **This binds the message, not the files it writes.** A `<details>` block in a README, an issue,
  a pull request or a docs page renders in a browser and is fine there.

</skills-plan>

## Guardrails

- **On request, never a mode.** One summary per invocation. This skill never promises to reformat later answers, and never says it is "still active".
- **Terminal text, no file.** Nothing is written to the repo.
- **Summarise, never extend.** No new work, no fixes, no commits, no pushes — and nothing in the summary that did not happen. A gap in the record is reported as a gap.
- **Attribution-free** — no `Generated with`/🤖 line, no session url, no agent self-naming.
- **Secret-free.** A summary that quotes a diff, a log line or an env dump is exactly where a token gets copied out of the repo and into a chat log. Scan what is quoted and leave it out, naming where it lives instead.

## Reference

**Open [REFERENCE.md](REFERENCE.md) at step 3** to resolve the language of the headings and the prose, **at step 2 when a git read asks for permission**, and **when a summary may be the wrong artefact** — it names the neighbours that fit instead.
