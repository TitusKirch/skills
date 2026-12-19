---
name: compact-readme
metadata:
  summary: Slims down an existing overstuffed README without losing information.
description: Compacts an existing README so the install/run command is easy to find. Preserves facts by merging sections, folding details or linking to published docs, and keeps the kirchDev house style. Use to tighten, condense or declutter a README. Do not use to create one.
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash(wc:*)
---

# compact-readme

Resolve [config](REFERENCE.md#config) before planning cuts. Read and measure the README. Preserve every fact. For a missing README, use **Optional** `write-readme` or report its absence and stop.

## Hosted docs

With `docs.url` set, keep the hero, tagline, applicable badges, one short runnable hook, install essentials and a prominent Documentation link near the top. Keep a one-line link to the contribution guide where the project accepts contributions and has a guide, plus the usual Versioning and License footer.

Omit separate Quick start and Features sections, option tables, configuration reference, guides and FAQ, including collapsed copies. Replace covered detail with published links. Keep facts without published coverage in their shortest usable form, including facts found only in an unpublished draft. Name those facts in the planned cuts and final report. Write only the README. See [hosted link rules](REFERENCE.md#hosted-docs-links) for publication evidence.

Use the diagnosis and confirmation below in both modes. The ordinary transforms, target structure and optional destination question apply only without hosted docs.

## Step 1 — Diagnose (measure before you cut)

1. **Read the whole README** and count total lines (`wc -l README.md`).
2. **Attribute the bulk** — which sections eat the most lines? Usual culprits: long feature bullet walls and big Configuration/Options tables.
3. **Spot redundancy**, e.g.:
   - the tagline restated in hero + hook + a later sentence,
   - a runtime/requirement note ("needs Bun, `npx` won't work") repeated across hero, install, and a callout,
   - a repeated core claim ("round-trip preserving", "zero-config") stated in several places,
   - **a block that mirrors a file the repo ships** — every config option out of a schema, every script out of `package.json`, every env var out of `.env.example`. This one is not merely long: it is duplicated state, so it is already wrong somewhere or will be at the next commit.
4. **Check the house style** is intact (centered hero, section emojis, Versioning/License closers) — preserve whatever is already correct.

Present the diagnosis (line count, biggest sections, redundancies found) and the planned cuts **before** editing — see [Interaction](#interaction).

## Step 2 — Transform without hosted docs

Aim to halve visible lines while preserving every fact:

1. **Feature list → ~8–10 real highlights + a `<details>` superset.** Trim the visible list to genuine highlights. Move implementation detail (regexes, internal parser rules, full theme/color-key lists, every single keybinding) out of the highlights. Put the **complete, categorized** list into `<details><summary>Full feature list</summary>…</details>` as a superset — nothing is lost.
2. **Configuration/options → teaser + minimal example + `<details>`.** Keep a short teaser sentence and one minimal config example visible; collapse all option tables and theme/color keys into `<details><summary>All configuration options</summary>…</details>`. Keep everything in **one file** — do not spin out to `docs/` unless the user explicitly asks.
3. **Merge Install + Quick start** into one "Install & run" section. State the runtime requirement **exactly once**, as a `> [!IMPORTANT]` callout in that block, including the concrete gotcha (e.g. "`npx` won't work").
4. **Dedupe repeated claims** — pick the single best spot for each restated tagline / requirement / core claim and remove the echoes.
5. **A block mirroring a file → the values that matter + a link.** Where a table was transcribed from a schema, `package.json` or `.env.example`, `<details>` is the wrong tool: collapsing a copy keeps its drift and merely hides it. Keep the two or three values a newcomer actually sets, then point at the file that owns the rest. **Nothing is lost** — the content was never the README's to hold; it is going back to the one place that cannot go stale. Name the file in the plan so the move is visible.
6. **Reduce bold density.** If every bullet is fully `**bold**`, nothing stands out. Bold only ~the first phrase of each bullet.
7. **Tighten prose** — e.g. a Why/Problem section from 3 paragraphs to 2 — but keep the author's voice; do not flatten it into generic AI slop.

## Step 3 — Target structure without hosted docs

```text
Hero (logo, tagline, badges, optional demo GIF)
Hook (1 code line + ~2 sentences)
🤔 Why (problem → solution, tight)
📦 Install & run (merged; requirement callout ×1)
✨ Features (~10 highlights + <details> full list)
[optional] 🧪 CI / scripting (short standalone block, if it deserves one)
⚙️ Configuration (teaser + example + <details> tables)
🤝 Contributing
🛣️ Versioning
📄 License
```

Use the prescribed section emojis from `write-readme`'s REFERENCE (**Section emoji catalogue**).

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

- **Preserve every fact.** Without hosted docs, fold or merge detail, or link to a repo file that already holds the copied facts.
- **Preserve the house style strictly** — centered hero in `<div align="center">`, section emojis, Versioning/License at the end. For kirchDev repos, treat `write-readme` as the style source of truth.
- **Preserve** badges, the demo GIF and the license/author line. Preserve existing links except where hosted links replace covered detail.
- **Factual accuracy** — never rewrite or invent defaults, flags, or option values. Copy tables **verbatim**; only move them.
- **Formatter check** — read whether the repo's formatter covers `README.md`, never assume it does not: oxfmt and Prettier both format Markdown unless a path is excluded (the formatter's own ignore file or config, or the staged-files task). **Covered** → run the formatter on `README.md` after editing and keep what it produces, so the commit hook and CI see no diff; a centered hero or a `<details>` block the formatter would break is a reason to restructure that markup, or to ask for an exclusion — not to skip the formatter. **Excluded** → leave it unformatted, as the repo decided.
- **Report visible-line delta** after the rebuild: before vs after (outside `<details>`), plus a short "what moved where" list.

## When not to / when to ease off

- **If the README is already lean**, don't force structural surgery. Just smooth redundancy and bold density, and say so in the report.

## Interaction

Before writing, show the **diagnosis + planned cuts**, then ask:

1. **Aggressiveness** — light / medium / aggressive.
2. **Full feature list without hosted docs** — collapse into `<details>` _(recommended default)_ or move to `docs/` where the [resolved config](REFERENCE.md#config) allows it.

Then apply, and end with the before/after visible-line count and the "what moved where" summary.

## Reference

- **Open it at step 2, the moment a section needs a specific transform** — which `<details>` shape a given block folds into, how bold-density is thinned, how Install and Quick start merge with the requirement stated once, and the envprism before/after when a plan needs a precedent to point at: [REFERENCE.md](REFERENCE.md).
- **When the question turns out to be house style rather than compaction** — which emoji a section takes, which badge, which closer — it is `write-readme`'s answer, not this skill's. Compaction never re-decides it.
