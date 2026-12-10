---
name: write-readme
metadata:
  summary: Generates project READMEs in the kirchDev house style.
description: Generates project READMEs in the kirchDev house style — centered hero header with emoji + bold tagline, a one-liner code-snippet hook, feature bullets with prescribed section emojis, and standardized closing sections (Versioning, License). kirchDev-specific — use when the user asks to write, draft, scaffold, or regenerate a README.md for a kirchDev / IT-Dienstleistungen Titus Kirch repository, or when starting a new repo of that owner that needs its top-level README. Not for another owner's repository, and not for editing arbitrary unrelated READMEs.
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash(git ls-files:*)
  - Bash(git diff:*)
  - Bash(git cat-file:*)
  - Bash(git hash-object:*)
---

# write-readme

## Quick start

1. **Read the repo first.** Take the name and description from the manifest and the hook from a working example. Resolve [config](REFERENCE.md#config) before choosing sections. Ask only for editorial choices the repo and request leave open, such as a missing tagline, the hero emoji or which hook leads.
2. Fill [the template](templates/README.template.md), using the relevant sections in order and the prescribed emoji. Follow [Hosted docs](#hosted-docs) when `docs.url` is set.
3. Show the draft before writing. Confirm optional sections where they apply. In unattended runs use [the write rules](REFERENCE.md#config) and report any open editorial choices.

## Hosted docs

Keep the hero, tagline, applicable badges, one short runnable hook, install essentials and a prominent Documentation link near the top. Add a one-line contribution-guide link when the project accepts contributions and has a guide, then the usual Versioning and License footer.

Omit Quick start, Features, option tables, configuration reference, guides and FAQ, including collapsed copies. When regenerating a README, keep each still-accurate fact without a published docs destination in its shortest usable form and report what's missing. Use [the hosted link rules](REFERENCE.md#hosted-docs-links) before replacing any detail.

## Canonical structure without hosted docs

| #   | Section            |   Emoji   | When to include                                                       |
| --- | :----------------- | :-------: | :-------------------------------------------------------------------- |
| 1   | Hero block         | (project) | Always — `<div align="center">` + `# {emoji} {name}` + bold tagline.  |
| 2   | Badges             |     —     | Only for public packages (Packagist / npm / CI / license).            |
| 3   | Hook               |     —     | Always — fenced code block + a single "That's it. …" sentence.        |
| 4   | Installation/Stack |    📦     | Always (label "Installation" for packages, "Stack" for infra/apps).   |
| 5   | Quick start/Setup  |    🚀     | Always (label "Quick start" for packages, "Setup" for infra/apps).    |
| 6   | Features           |    ✨     | Always — bullet list, each bullet `**{emoji} Title** — body.`         |
| 7   | Domain sections    |  varies   | As many as needed; pick emoji from the catalogue in REFERENCE.md.     |
| 8   | Contributing       |    🤝     | If the repo accepts external PRs.                                     |
| 9   | Versioning         |    🛣️     | Name the detected release tool, else link CHANGELOG.md, else omit.    |
| 10  | License            |    📄     | Where the repo has a licence — link to LICENSE + the holder it names. |

> [!NOTE]
> **Installation / Quick start lead, then Features** — surfacing the install/run command near the top lets a reader reach it in ~30 seconds. Merging Installation + Quick start into a single **Install & run** section is acceptable (and is what `compact-readme` produces from a scaffolded file).

## Style rules

- **Hero** is wrapped in `<div align="center">…</div>`, followed by `---`.
- **Tagline** is one line, bold, em-dashes for emphasis. No period unless it's a full sentence.
- **Hook** uses a real, copy-pasteable snippet — the most representative thing the project does in 1–6 lines. Follow with one sentence ending in "That's it. …" pattern.
- **Feature bullets**: `- **{emoji} Title** — sentence.` Emojis act as scannable column-1 indicators.
- **Tables**: left-aligned (`| :--- |`).
- **Callouts**: use `> [!TIP]`, `> [!IMPORTANT]`, `> [!NOTE]` — never plain blockquotes.
- **Never mirror a file the repo already ships.** A README's job is the shortest path from landing to running — not a second copy of `package.json`'s scripts, a schema's option table, an `.env.example`, or a workflow. Show the handful of values a newcomer needs, then link the file for the rest. A copied table is wrong at the next commit and nothing will tell you; the repo, not the README, is the source of truth.
- **Closing sections** follow the [template](templates/README.template.md) and [footer rules](REFERENCE.md#closing-footer-mandatory). Read the release tool and changelog from the repo. Use the licence and holder in its licence file. If there is no licence file, omit the section and report the gap.
- **Another owner's repo is not this skill's.** The house style is one owner's. Asked for a README where the licence, the remote or the manifest names somebody else → say so before writing, and write it only on a yes — then without the house footer's holder, and without a Versioning block the repo does not back.

## Gap report (mandatory final step)

After writing the README, end the turn with a short report naming what [REFERENCE.md](REFERENCE.md) **prescribes** but does not yet cover.

**Three kinds are reportable, and nothing else.** They mirror REFERENCE.md's three prescriptive tables one for one — a gap is a hole in a table that _binds_, so what the skill does not prescribe cannot have one. There is deliberately **no catch-all line**: a fourth kind arrives only when the skill grows a fourth prescriptive table, and gains its report line in that same change.

- **Hero-emoji gaps** — you fell back to 📦 because no project type in the hero table matched.
- **Sections without a prescribed emoji** — an H2 you had to invent an emoji for because it isn't in the section catalogue.
- **Badges without a palette color** — a badge _purpose_ that fits none of `primary` / `neutral` / `success` / `laravel` / `php` / `node` / `warning`.

Two things look like gaps and are not:

- **Feature-bullet emojis are free-form — never report one.** REFERENCE.md's `Feature-bullet emojis` table says so itself: it is a suggestion list, not a catalogue, so an emoji it doesn't list is the table working as designed, with nothing to fold back in. Borrowing one from the section catalogue is fine too — the two already overlap on 🏢, 🧪, 🔍, 🧩 and 🗂️.
- **A missing badge _set_ is not a missing palette _color_.** The reportable case is a purpose with no token, never a project shape without a ready-made block under **Standard sets**. A public package that hasn't reached the registry yet takes the standard npm set unchanged — that is the decision, not a gap in it.

Format:

```text
Gap report — improvements for write-readme:
- Hero type "{description}" — no catalogue entry; used {emoji}.
- Section "{name}" — no catalogue entry; used {emoji} as ad-hoc choice.
- Badge "{purpose}" — no palette token; used color={hex}.
```

If everything was covered, say so: `Gap report: no gaps — every section and badge matched the catalogue.`

**Only report; do not edit REFERENCE.md or this skill yourself.** The user decides whether to fold the gaps back in.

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

- **Confirm the draft before writing.** Unattended, show the draft and write only when [git can restore it](REFERENCE.md#config).
- **Keep the generated README attribution-free** — no agent self-naming, no `Generated with`/🤖 line, no session URL. A README is the project's front door, not a record of who wrote it.
- **No secrets** — the hook is real, copy-pasteable code: scan it for tokens, keys and `.env` values, and show a placeholder rather than a live one.
- **Only the requested action** — this skill owns `README.md`. It never edits the files the README links to, and never commits.

## Reference

- **Open it the moment a hero, a section, a feature bullet or a badge needs its house-style value.** Every one of them is a catalogue lookup, never a choice a run makes for itself — a guessed emoji or an invented badge colour is exactly the drift this skill exists to prevent: [REFERENCE.md](REFERENCE.md).
- **Copy this first and fill it in place** — the canonical section order is already in it: [templates/README.template.md](templates/README.template.md).
