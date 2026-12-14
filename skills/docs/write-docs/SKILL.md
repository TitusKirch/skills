---
name: write-docs
metadata:
  summary: Writes feature pages, scaffolds docs trees and reconciles their structure in the TitusKirch docs format.
description: Writes feature documentation and reconciles a project's docs/ tree in the TitusKirch format — scaffolds the tree when it is missing, adds a page to the right section, reconciles pages without rewriting prose, previewed before writing. For an architecture decision, use write-adr; for cleaning up the ADR log, use prune-adrs. Use when the user wants to write, add, scaffold or update documentation, document a feature, or says things like "write the docs", "add a docs page", "document this", "Doku schreiben", "docs aktualisieren". Also offer it once a feature has cleared review and final approval, to document the shipped result as pages.
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash(jq:*)
---

# write-docs

Use Markdown with `title` and `description` frontmatter and numeric path prefixes. Read the [reference](REFERENCE.md) for section, locale, media and render rules, and copy a [template](templates/) when adding a page.

## Choose the job

Resolve config through [the bundled resolver](REFERENCE.md#reading-the-config) before indexing `docs.*`. If `docs: false`, stop and say docs are turned off in `.tituskirch-skills.json`. An absent block takes the defaults.

- **Scaffold** when the `docs/` tree is missing. **Add or edit** when asked to document a topic. **Reconcile** when asked to align the tree with the format.
- Offer add or edit after a feature reaches final approval, with the same plan → confirm → apply workflow. Honor previews and dry runs.
- Read the live tree and resolve [docs config](REFERENCE.md#config). Check for [released agent skills](REFERENCE.md#agent-installation) when scaffolding, updating setup or reconciling.
- Before a scaffold or reconcile, find the repo's [enforced docs rules](REFERENCE.md#enforced-docs-rules) and plan within them.
- With `docs.render: duxt`, follow the [resolved release](REFERENCE.md#duxt-components) for components and badges. See [site config](REFERENCE.md#duxt-site-config) for scaffold, homepage edits and reconcile.

## Route a topic

For `package` and `cli`, give each user-facing feature one [guide](templates/feature.md), even when the source demonstrates it. Keep setup and usage together. Lead with the purpose, minimal example and result, then show variations, options and edge cases. Keep a feature's rationale on its page under `## Why it works this way`, never split into a concept or reference page. Use `concepts` only for rationale spanning features, such as architecture or config merging.

For `app`, `service` and `infra`, put usage in a guide or tutorial, a repeatable task in a how-to under `guides`, and subsystem rationale in `concepts`. Use `reference` for lookups with no machine-readable source or to link to the source and explain combinations it cannot express.

A concept page holds only context the source cannot supply, explained through seams, invariants and rationale.

Docs stand on their own, and the README may link to them. Keep setup and first run in the docs. Route run and deployment procedures to `operations`, project rules to `conventions` and maintainer material to `contributing`.

Route pages to [flat type sections](REFERENCE.md#flat-sections) with adjacent prefixes for related siblings.

**Decisions belong to `write-adr`.** Keep `99.adr/` and its index out of the default-locale write set. For an architectural decision, name the optional call to `write-adr` and let it apply its threshold. If unavailable, list the candidate and why. Explain current behavior in an ordinary page.

## Write and verify a page

- After a short introduction, show the smallest runnable example before the first task heading. Show each released command once, except for the [agent landing line](REFERENCE.md#agent-installation). Group equivalent variants and give distinct workflows their own task headings. Carry one realistic example and consistent names across related pages.
- Verify defaults, flags, commands and keys against current code, their shipped schema, help or config. Omit unverifiable claims and name them in the plan and final report. Link each fact's canonical page, and link to the schema, `--help` or config. Show options by example and keep generated tables with their generator.
- Follow [Google's documentation style](https://developers.google.com/style/), the glossary, product spelling and `docs.instructions`. Use Note and Warning in portable Markdown and verified callouts in duxt. Omit internal symbols, release history, checklists and stock counts. Keep or offer a [comparison page](REFERENCE.md#comparison-pages) where it helps readers choose by capability and behavior. Omit version numbers from comparisons.
- Follow the [media contract](REFERENCE.md#media) for `docs/_assets/`, reproducible captures and optional delegation to `record-demo`. Report any outstanding capture. Scan generated docs for secrets and exclude them. Omit emojis and authoring attribution.

## Scaffold

1. Resolve `docs.preset` or detect by primary consumption: invoked CLI, imported package, used UI app or backend service, or applied infrastructure. Ask where signals genuinely tie. Start with the [preset's sections](REFERENCE.md#presets).
2. Drop sections that would only redirect to another docs page, schema or shipped reference. Give the reasons in the plan.
3. Give each new `getting-started` a [first run](templates/first-run.md) from install or wiring to a visible result. Lead with a released channel and state the others' status. On confirmation, scaffold the landing and [sections](REFERENCE.md#tree-shape) for the mode. Number sections contiguously and mirror them across locales.

## Add or edit a page

1. Search for the canonical page and update it in place. Preserve inbound heading anchors or update affected links in the plan. For `getting-started`, preserve or supply the short first run and verify the lead install channel is available at the documented version. For a requested translation only, scope the change to that locale and its index.
2. For new pages, use the next free `N.kebab.md` beside related pages. In a retained subject folder, add there and list it as a Decide finding. [Get approval](REFERENCE.md#reconcile-rules) for renumbering that moves a URL. Apply the [render rules](REFERENCE.md#render-mode) and [mark unshipped features](REFERENCE.md#status-marker).
3. On confirmation, write the page and matched locale changes at identical paths, including index links as needed. Translate visible prose, captions and diagram labels. Preserve shared media or verified local variants; report any missing capture.

## Reconcile

1. Read the whole live tree and resolve render mode before building the diff. Follow the [reconcile rules](REFERENCE.md#reconcile-rules) for mechanical fixes, explicit decisions about unknown keys and URL changes, missing values and ADR hand-offs.
2. Run [prose lint](REFERENCE.md#prose-lint) on the default locale. Report findings with paths and evidence, including split features, missing first runs, how-to checklists even mid-page, stock counts, duplication, secrets, media and [agent setup gaps](REFERENCE.md#agent-installation). Changes to these need separate work.
3. Show the plan and diff. On confirmation, fix structure and frontmatter inside `docs/`. Preserve default-locale prose. Regenerate listed locales, preserving ADR IDs and status. Keep shared media in place and report missing required translations of media.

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

## Gap report (mandatory final step)

Report uncatalogued sections, page types and presets (`Gap report: section "{x}" — no catalogue entry; added ad hoc.`). The user folds gaps into REFERENCE.md. When a subject section is proposed, report where each page goes and how related pages sit together in their type section. Report a genuinely missing type as a gap. Under duxt, feature-area sections split from `guides` are no gap. Exclude [named directories](REFERENCE.md#named-directories-that-are-not-sections) and [locale roots](REFERENCE.md#locales). If everything matched, write `Gap report: no gaps.`

**Report the gap, not the rule you had to break.** Pages needing a form the convention forbids call for the [render mode](REFERENCE.md#render-mode): name `docs.render` once instead of a gap per rule. Following the mode's flips is never a gap.
