---
name: write-docs
metadata:
  summary: Scaffolds, extends and reconciles a project's docs/ tree in the TitusKirch docs format; ADRs go to write-adr.
description: Writes, extends and reconciles a project's docs/ pages in the TitusKirch format — scaffolds the tree when it is missing, adds a page to the right section, reconciles pages without rewriting prose, previewed before writing. For an architecture decision, use write-adr; for cleaning up the ADR log, use prune-adrs. Use when the user wants to write, add, scaffold or update documentation, document a feature, or says things like "write the docs", "add a docs page", "document this", "Doku schreiben", "docs aktualisieren". Also offer it once a feature has cleared review and final approval, to document the shipped result as pages.
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash(jq:*)
  - Bash(grep:*)
---

# write-docs

The TitusKirch **docs format** — one opinionated, stack-agnostic convention for a project's `docs/` tree, the same in every repo (including client projects). This skill owns the convention; the page mechanics live in [REFERENCE.md](REFERENCE.md), the skeletons in [`templates/`](templates/). Pages are plain Markdown with `title` + `description` frontmatter and numeric-prefixed paths — a clean tree any file-based docs generator can render, index, and feed to an LLM.

**Portable is the default; a rendered site is an opt-in mode.** A repo that publishes its `docs/` through a rendering theme sets `docs.render` in the config, which flips five page rules and nothing else — the [render mode](REFERENCE.md#render-mode). It is **declared, never detected**, so a repo that has not written the key gets the portable tree above, unchanged.

**Opted out?** If the repo config sets `docs` to `false`, this skill is **disabled** for the repo — **stop immediately** (including the proactive trigger) and tell the user docs are turned off in `.tituskirch-skills.json`. An _absent_ `docs` block is **not** disabled — that falls back to defaults/detection. Check `.docs == false` on the resolved config before any job — and before indexing `.docs.*`. A missing `jq` or config exits non-zero too, so a pass is not evidence the config was read.

## Jobs — pick by repo state + intent

| State / intent                              | Job           |
| :------------------------------------------ | :------------ |
| `docs/` missing                             | **scaffold**  |
| `docs/` exists + "document feature X"       | **route/add** |
| "update / align / migrate / reconcile docs" | **reconcile** |

Optional command shortcuts in clients that expose them: `write-docs init`, `write-docs add <topic>`, `write-docs reconcile`. Otherwise infer from state and the request. **Always: plan → confirm → apply.**

**Proactive trigger** — don't wait to be asked. Once a feature has passed all its reviews and reached final approval (signed off or merged), engage this skill yourself and run the **route/add** job for that feature. Trigger on _final approval_, not on _implementation finished_ — code still facing review is too early, and a feature that gets reworked shouldn't be documented twice. The write still follows plan → confirm → apply. **A finished feature is documented as pages, never as an ADR**: its behaviour, rules and parameters go to `concepts`, `guides` and `reference`, where they can be edited when the feature changes ([decisions](#decisions-belong-to-write-adr)).

## What belongs in docs at all

**Code says what happens. Docs say why.** An agent reads the code, so a page that narrates what the code does is a slower, staler copy of something already open in the editor — and if the code needs narrating, the fix is the code, not a page about it.

Before writing anything, ask what the reader could **not** recover by reading the source. Exactly three answers survive that test:

| Code cannot express           | Because                                                                                      | Goes to                       |
| :---------------------------- | :------------------------------------------------------------------------------------------- | :---------------------------- |
| **The roads not taken**       | What was rejected, and why, leaves no trace in what shipped                                  | `adr`, `concepts`             |
| **How new work here is done** | The intended approach for the next change is not a property of the current one               | `conventions`, `guides`       |
| **Where to start**            | A repo has no first line; which seam to enter by, and how the parts relate, is not in a file | `concepts`, `getting-started` |

Everything else — what a function does, which options exist, what a command prints — either belongs in the code and its own reference output, or is [already in a file](#route--add--docs-exists) that owns it. If a planned page fits none of the three rows, that is the answer: don't write it.

## Routing matrix — what you changed → page type → section

| You added / changed                             | Page type                 | Section                                   |
| :---------------------------------------------- | :------------------------ | :---------------------------------------- |
| A user-facing capability's usage                | guide / tutorial          | `guides`                                  |
| A repeatable task / "add a new X"               | how-to (ends w/checklist) | `guides`                                  |
| A subsystem, model, or how-it-works             | concept / architecture    | `concepts`                                |
| A lookup value: env var, CLI flag, config, API  | reference entry           | `reference`                               |
| Setup / install / first-run change              | (update existing)         | `getting-started`                         |
| A run / deploy / maintain procedure             | how-to or concept         | `operations`                              |
| A project-specific rule or pattern              | concept                   | `conventions`                             |
| An architectural decision + its reasoning       | ADR — **`write-adr`'s**   | `adr`, never written from here            |
| An explanatory image or requested terminal demo | media in the owning page  | existing section; artifacts in `_assets/` |

A real feature usually spans several types: how-it-works (`concepts`) + usage (`guides`) + lookup values (`reference`). **"How it works" means the shape and the reasoning** — the seams, the invariants, why it is built this way — never a walk through the implementation, which the code states better and keeps current for free.

**The `reference` row is the one to challenge.** Lookup values earn a page only where nothing machine-readable already holds them — an HTTP API with no published schema, env vars with no `.env.example`. Where a schema, a manifest or `--help` is the real answer, the reference page is one sentence naming it plus whatever it cannot say (which values are safe to change, which combinations conflict). A transcribed option table is the single most common stale page in any repo. **Lead with how-it-works and how-to-use; push every lookup value to `reference` and link to it.** Page type is implied by section + template — it is **not** a frontmatter field. Catalogue, core sections and presets: [REFERENCE.md](REFERENCE.md).

**ADRs are not this skill's.** The decision log in `docs/99.adr/` has its own contract — a fixed section, a permanent id per record, an append-only lifecycle — and `write-adr` owns all of it. A concept page explains how a thing works _today_ and is edited when it changes; an ADR records why an architecture was chosen, _then_, and never changes.

**Media follows its own [contract](REFERENCE.md#media).** Use `docs/_assets/` for documentation captures, reuse artifacts shared with a README, and prefer Mermaid for diffable diagrams. For a requested terminal capture, optionally call `record-demo` with the page, docs context and output path; its absence leaves an explicitly outstanding capture. The writer owns inclusion/layout and the capture skill owns production/verification.

## Decisions belong to write-adr

**This skill never writes into `docs/99.adr/`.** When a change carries a decision, ask first whether it is a **page**: what a feature does, its rules and parameters, how it is rolled out, and how it is implemented all go on pages here, because they change with the feature. Only an **architectural** decision — a boundary, an ownership, an integration, a technology with lock-in, a cross-cutting convention — is a record, and then the plan **names `write-adr`** as the step that writes it. That skill applies its own threshold, which turns most candidates back into pages.

**`write-adr` is an optional call.** Not installed → list the decision in the plan as an **ADR candidate**, with the reason it might clear the bar, and write nothing in `99.adr/`. A candidate left unwritten costs nothing; a record written without the threshold behind it can never be removed.

## Scaffold — `docs/` is missing

1. **Resolve the preset** — `docs.preset` config → detect from the repo (bin/CLI → `cli`, a published manifest — library, module, agent/skill set → `package`, a UI app → `app`, a server entrypoint with no frontend build → `service`, IaC → `infra`) → ask. The preset is the **whole** set of sections to scaffold; none is implicit. **Several signals hit at once in most repos** — a CLI that also publishes a library, a module shipping a demo app — so resolve by **how the thing is primarily consumed**, not by what the repo contains: invoked → `cli`, imported into another project → `package`, run and used → `app`/`service`, applied to an environment → `infra`. Genuinely co-equal → ask.
2. **Resolve the language, then the locales** — `docs.language` → root `language` → existing docs/repo language → `en` (see [REFERENCE.md#config](REFERENCE.md#config)). That is also the tree's **default locale**, living at the source root with no folder of its own. `docs.locales` names the **additional** ones, each a folder inside the source (`docs/de-DE/`); absent means single-locale, exactly as before ([Locales](REFERENCE.md#locales)). When set, `docs.instructions` shapes the generated-docs wording (tone, house conventions) — additive only, never overriding the docs format or guardrails.
3. **Resolve the [render mode](REFERENCE.md#render-mode)** — `docs.render`, or portable. **Read the key; never infer it** from a dependency or a config file, and never offer to write it — a repo states its own rendering target, and detection reads the tree that most needs the mode as the one that needs it least. Portable is the answer whenever the key is absent.
4. **Plan the tree** — the preset's sections, plus any its conditional column earns here; show it.
5. **Drop any section that would only redirect.** For each planned section ask: does this repo have a page's worth of material that is **not** already canonical somewhere else — a README that covers install and first run, a committed schema that _is_ the config reference, per-module docs that ship with their module? If not, the section's `index.md` can only say "the real thing is over there", which costs a click and returns nothing. Leave it out, name it in the plan with the reason, and let **route/add** create it later when it has a page of its own. This applies to every section the preset names — a preset is the starting set, not an obligation.
6. **On confirm** — create numeric-prefixed section dirs, each with an `index.md` (frontmatter `title` + `description`, plain-text H1), plus a `docs/index.md` landing page. Generated docs are emoji-free. Skeletons: [`templates/`](templates/), with the [render mode](REFERENCE.md#render-mode)'s flips applied on copy where it is on. **Then, for every locale `docs.locales` lists**, write the same tree translated under `docs/<locale>/` — same paths, same numeric prefixes, same slugs, with only `title`, `description` and body prose in that language.

A scaffold that produces one section is a **success**, not a failure — the tree's job is to hold what has no other home, and in a repo whose parts already document themselves that can be a single section. Numbering starts at `1.` over whatever survives, so nothing looks missing.

## Route / add — `docs/` exists

1. Run the routing matrix; list **every** page to create or touch.
2. New page → next free `N.kebab.md` in the section, frontmatter `title` + `description`, body from the matching template, then link it from that section's `index.md`. **Under the [render mode](REFERENCE.md#render-mode)** the same step drops the body H1, writes an absolute doc path, and leaves the section index to its page-cards component rather than gaining a bullet.
3. **How-tos end with a checklist.** Add a `> [!NOTE]` **Status** callout (see [REFERENCE.md#status-marker](REFERENCE.md#status-marker)) if the feature isn't shipped yet — the [render mode](REFERENCE.md#render-mode) writes that marker as its own callout component instead, because the blockquote form does not render there at all.
4. **Delta principle** — don't restate what something else already documents; link it, and write the project-specific delta plus the glue. Three sources outrank a page here, in descending order of how badly a copy hurts:
   - **A file in this repo.** `package.json`'s scripts, a workflow, a schema, a lockfile, a config — a doc that lists their contents is wrong the moment the file changes, and nothing will tell you. Name the file and what is surprising about it; never transcribe values, versions or option tables out of it. **A count of what the repo holds is such a value** — "the twenty-eight skills", "nine of them call another" is stale with the next addition while the sentence around it still reads true. Write "the skills", "most", "a few".
   - **Anything the repo ships.** A library, plugin or skill travels without `docs/`, so it must carry its own reference — a second copy here is the one guaranteed to drift.
   - **An authoritative upstream source** — framework docs, a dependency's README, a standard.
     A strong guideline, not a hard block: cross-cutting glue, and the reason a thing is set the way it is, are exactly what no source file states.
5. **Updating** an existing topic — the one-topic-per-page rule means there's usually exactly one page; `grep docs/` for the term, edit it **in place**, never open a second page on the same topic, and update affected reference tables + cross-links. **Never for an ADR** — `99.adr/` is `write-adr`'s, and a changed decision there is a new record, not an edit.
6. Verify every fact against current code before writing.
7. **Every listed locale gets the same page change, in the same plan.** A page created or edited in the default tree is written to `docs/<locale>/` at the identical path for each locale `docs.locales` names — the section `index.md` link included. One change, every tree: leaving the translation for later is what puts them out of step, and the [locale contract](REFERENCE.md#locales) is that they never are. Translate alt text/captions and visible Mermaid labels; preserve shared media references or verified localized variants and report missing required captures. Never copy or generate media in a translation sweep. With `docs.locales` absent this step does not exist.

## Reconcile — align existing docs to the convention

Desired-state, idempotent — like a `--fix` linter for the docs tree.

1. Read the **whole** `docs/` tree fresh (it is live state — never cached).
2. **Resolve the [render mode](REFERENCE.md#render-mode) before diffing anything** — it decides which convention the tree is being measured against, and two of the mechanical fixes below are destructive under the wrong one: they would strip the theme's frontmatter fields off the pages that need them and rewrite the mode's absolute doc paths into dangling relative ones.
3. Diff against the convention and group the plan:
   - **Auto-fix (mechanical)** — numbering gaps/dupes, a missing `index.md`, unambiguous broken links, and a frontmatter key **this format itself once wrote and has since removed**. Nothing here changes what a reader, a site or a link sees.
   - **Decide (it means something to somebody else)** — a **frontmatter key this format does not know** (`slug`, `sidebar_position`, `sidebar_label`, `id`, `permalink`, `aliases`, `nav_order`, …) and a **file rename** to the `N.kebab.md` form in a tree some generator builds URLs from. An unknown key is not noise: it is another tool's instruction — the page's address, its place in a sidebar, a redirect — and a rename moves a URL people have linked. The plan lists each **with what it does today** and proposes to **keep** it. It goes only on an **explicit yes to that item**, asked apart from the plan's own confirmation; a yes to the plan removes none of them.
   - **Prompt (value-needing)** — a missing required field (`title`/`description`): derive a candidate from the H1 / first paragraph and confirm.
   - **Hand-off** — a **dedicated ADR directory outside `99.adr/`** (`docs/adr/` and near variants): decisions recorded in someone else's format, missing from the decision log. Report it and name `prune-adrs`, whose **import** job brings it in record by record through `write-adr`'s threshold. Nothing here moves it.
   - **Report only** — a **count of what the repo holds** written into a page's prose ("the twenty-eight skills", "nine of them call another": [Route / add](#route--add--docs-exists) says why it goes stale), named with its page and sentence and never rewritten — a threshold, a limit or the size of a fixed vocabulary ("the eight lifecycle states") is not one; a how-to without a checklist, a page that fits no section, suspected duplication of an upstream source **or of a file in the repo**, any secret detected, missing image targets or required capture sources, suspected unused assets and missing required localized captures. Media is never auto-edited; docs-only non-use is not proof of repo-wide orphanhood ([media contract](REFERENCE.md#media)).
4. Show the **plan + diff**; on confirm apply **only structure + frontmatter**. **Never rewrite prose. Only touch files inside `docs/`.** One exception, scoped: a **locale tree**, which is regenerated rather than reconciled.
5. **Regenerate every listed locale from the default tree.** Where `docs.locales` names a locale, the sweep rewrites `docs/<locale>/` — structure derived from the source, `title`, `description` and body prose translated. This is the one place a reconcile **writes prose**, and it is scoped to the locale trees: the default-locale tree keeps _prose untouched_ in full. For translated pages inside a locale root structural drift is **never** categorized or reported — it means the sweep had not run ([the rules](REFERENCE.md#locale-trees-are-regenerated-not-categorized)). Translate alt text/captions and visible Mermaid labels; preserve shared media references or verified localized variants and report missing required captures. Never copy or generate media in a translation sweep. With `docs.locales` absent this step does not exist.

`99.adr/` is **not reconciled here at all** — the log, its ids and its `index.md` are `write-adr`'s, so a finding there is reported and that skill named. A **translated** ADR is the one exception, in the other direction: the record is the source file and its translation a rendering of one, so a locale tree's `99.adr/` is regenerated with the rest of that tree — ids, filenames and `status` copied across untouched.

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

## Guardrails (inherited)

- **Docs are never the source of truth — the repo is.** Code says what happens; a page exists for the why, the rejected alternatives, and the way in — the three things [code cannot express](#what-belongs-in-docs-at-all). Documentation that mirrors code or a file costs tokens on every read and starts lying at the next commit, so when a page would restate one, link it and write only the delta.
- **Plan/preview first; apply only after confirmation.** Respect plan-only / dry-run.
- **Keep generated content attribution-free** — no agent self-naming or `Generated with`/🤖 lines.
- **No secrets** in generated docs — scan, warn, exclude.
- **Only the requested action** — nothing closed or changed unasked.
- **No cache** — the `docs/` tree is live state, always read fresh.
- **Translated pages are generated, never authored.** Listing a locale in `docs.locales` binds this skill to maintain _and_ translate it, and a sweep rewrites it from the source — so a correction made inside `docs/<locale>/` does not survive. Corrections go to the source page, or to the wording guidance `docs.instructions` carries. A missing translation is legitimate and never a defect to fix ([Locales](REFERENCE.md#locales)).

## Reference

- **Open it where the body's routing matrix stops deciding for you** — which sections a preset scaffolds, what frontmatter and status marker a new page carries, which type a slug is allowed to be, whether a subject belongs in a folder or a section, and what a reconcile may change rather than only report: [REFERENCE.md](REFERENCE.md).
- **Open it before touching a repo that lists `docs.locales`** — which tree is the default locale, what a locale root may and may not be read as, what a sweep regenerates, and where the _prose untouched_ invariant stops holding: [Locales](REFERENCE.md#locales).
- **Open the [media contract](REFERENCE.md#media) before including a capture or reconciling assets** — destinations, optional capture delegation, locale sharing and report-only findings.
- **Copy one per page you are about to create**, matched to that page's type: [`templates/`](templates/). They are written for the portable default, so under the [render mode](REFERENCE.md#render-mode) apply that mode's flips as you copy — there is no second set of skeletons.

## Gap report (mandatory final step)

If you used a section, page type, or preset not in [REFERENCE.md](REFERENCE.md), end the turn with a short note (`Gap report: section "{x}" — no catalogue entry; added ad hoc.`). Only report; don't edit REFERENCE.md yourself — the user folds gaps back in. A new _slug_ is a real gap only when it names a missing **type**; a **subject** section (`plugins`, `themes`, `integrations`) is not — route its content into the type sections (nested if it needs grouping) and report that instead. Neither is a [named non-section directory](REFERENCE.md#named-directories-that-are-not-sections) such as `_partials/` or `_assets/` — it is catalogued, so it never triggers a report. A **locale root** (`de-DE/`) is not a section at all, so it never belongs in this report either. If everything matched: `Gap report: no gaps.`

**Report the gap, not the rule you had to break.** A run whose pages need a form the convention forbids has hit the case the [render mode](REFERENCE.md#render-mode) exists for — say so and name `docs.render`, rather than reporting five separate rules as five separate gaps, or breaking them quietly. Under the mode, following its flips is the convention and is never a gap.
