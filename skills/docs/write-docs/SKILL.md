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

Write one page that takes a reader through a feature. Use the project's source to check each example. The TitusKirch format uses Markdown, `title` and `description` frontmatter, and paths ordered by numeric prefixes. Start with the [reference](REFERENCE.md) for section, locale, media and rendering rules, and copy a [page template](templates/) when adding a page.

## Choose the job

Resolve config through [the bundled resolver](REFERENCE.md#reading-the-config) before indexing `docs.*`. If `docs: false`, stop and say docs are turned off in `.tituskirch-skills.json`. An absent block takes the defaults.

- **Scaffold** when the `docs/` tree is missing. **Add or edit** when asked to document a topic. **Reconcile** when asked to align the tree with the format.
- Engage add or edit proactively after a feature reaches final approval. The page follows the same plan → confirm → apply workflow as a direct request. Honor previews and dry runs.
- Read the live tree fresh each time. Resolve the preset, language, additional locales and explicit `docs.render` through [config](REFERENCE.md#config). Apply the [render rules](REFERENCE.md#render-mode) on copy. Portable is the default.

## Route a topic

For `package` and `cli`, a user-facing feature gets one page in `guides`, even when the source already demonstrates it. Use [the feature template](templates/feature.md). Give the reader the purpose and minimal example immediately, show the result, then cover variations, options in use and any useful edge cases. Keep the feature's setup and usage together. Use `concepts` for rationale that spans features, such as a caching model, and link to it from the affected pages.

For `app`, `service` and `infra`, route usage to a guide or tutorial and one repeatable task to a how-to under `guides`. Route a subsystem's model or rationale to `concepts`. Route a lookup to `reference` when a machine-readable source cannot serve it, or use the page to link to that source and explain combinations the source cannot express.

Across presets, route setup and the first visible result to an existing `getting-started` section or the canonical README. Put run and deployment procedures in `operations`, project-specific patterns in `conventions`, and maintainer material in `contributing`. A reference page can link to the examples in the owning feature page. Page type follows the section and template.

**Decisions belong to `write-adr`.** Keep `99.adr/` and its index out of the default-locale write set. For an architectural decision, name the optional call to `write-adr` and let it apply its threshold. If unavailable, list the candidate and why it might qualify. Explain current behavior in an ordinary page.

## Write and verify a page

- Start with a short introduction and code in its opening paragraph, then put the minimal runnable example before the first task heading. Use headings that tell the reader what to do. Carry one realistic example and consistent names through the page and its neighboring pages.
- Check every default, flag, command and configuration key against current code, the shipped schema, help or config before writing it. Leave an unverifiable claim out and name it in the plan and final report. Link each fact's canonical owner from other pages. Generated option tables belong with their generator. Link to the schema, `--help` or config and show options by example on the page.
- Group equivalent steps that differ by package manager, OS, shell, framework version or install channel. Give the instruction once and label the code blocks by variant. Under render mode use the target's verified tabs or code group. Use separate sections or pages for materially different workflows.
- Follow the [Google developer documentation style guide](https://developers.google.com/style/) for direct, active, present-tense wording. Use the repository's glossary and product spelling, and follow `docs.instructions` for tone and house conventions. Use only Note and Warning callouts, rendered with the target's syntax. Omit internal symbols, release history, checklists and comparison pages that copy other tools' versions.
- Follow the [media contract](REFERENCE.md#media) for `docs/_assets/`, reproducible captures and optional delegation to `record-demo`. Report any outstanding capture. Scan generated docs for secrets and exclude them. Keep generated pages emoji-free and attribution-free.

## Scaffold

1. Resolve `docs.preset` or detect by primary consumption: invoked CLI, imported package, used UI app or backend service, or applied infrastructure. Ask where signals genuinely tie. Start with the [preset's sections](REFERENCE.md#presets).
2. Drop sections that would only redirect. A README with install through first visible result can own getting started. A schema or shipped per-module docs can own their reference. Name dropped sections and the reasons in the plan.
3. For each `getting-started` section created, include a short [first run](templates/first-run.md) from install or wiring to a result the reader can see. Lead with an install path available at the documented version and state the status of other channels. On confirmation, scaffold the landing page and each section's `index.md` using contiguous prefixes for sections that survive the plan. Apply the render contract to the templates and mirror the tree under each configured locale.

## Add or edit a page

1. Search for the canonical page and update it in place. Preserve inbound heading anchors or update affected links in the plan. For `getting-started`, preserve or supply the short first run and verify the lead install channel is available at the documented version. For a requested translation only, scope the change to that locale and its index.
2. New page: choose the next free `N.kebab.md`, fill its frontmatter and link it from the section index. Under render mode, omit the body H1, use absolute doc paths and let the section's page cards list it. Add the [status marker](REFERENCE.md#status-marker) for an unshipped feature.
3. On confirmation, write the page and matched locale changes at identical paths, including index links as needed. Translate visible prose, captions and diagram labels. Preserve shared media or verified local variants; report any missing capture.

## Reconcile

1. Read the whole live tree and resolve render mode before building the diff. Follow the [reconcile rules](REFERENCE.md#reconcile-rules) for mechanical fixes, explicit decisions about unknown keys and URL changes, missing values and ADR hand-offs.
2. Run the [prose lint](REFERENCE.md#prose-lint) on the default locale. Report each finding with its page and evidence. Also report feature pages split across old guide, concept and reference roles, missing first runs, a how-to's `## Checklist` even when another heading follows, stock counts, duplication, secrets, and media findings. Keep these report-only. An existing repository's migration is separate work in that repository.
3. Show the plan and diff. On confirmation, apply structure and frontmatter fixes inside `docs/`. Keep default-locale prose untouched. Regenerate listed locale trees from the resulting default tree, including ADR translations with their IDs and status intact. Locale structural drift is handled by regeneration. Keep shared media in place and report missing translations of required media.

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

If you used a section, page type, or preset not in [REFERENCE.md](REFERENCE.md), end the turn with a short note (`Gap report: section "{x}" — no catalogue entry; added ad hoc.`). Only report; don't edit REFERENCE.md yourself — the user folds gaps back in. A new _slug_ is a real gap only when it names a missing **type**; a **subject** section (`plugins`, `themes`, `integrations`) is not — route its content into the type sections (nested if it needs grouping) and report that instead. Neither is a [named non-section directory](REFERENCE.md#named-directories-that-are-not-sections) such as `_partials/` or `_assets/` — it is catalogued, so it never triggers a report. A **locale root** (`de-DE/`) is not a section at all, so it never belongs in this report either. If everything matched: `Gap report: no gaps.`

**Report the gap, not the rule you had to break.** A run whose pages need a form the convention forbids has hit the case the [render mode](REFERENCE.md#render-mode) exists for — say so and name `docs.render`, rather than reporting five separate rules as five separate gaps, or breaking them quietly. Under the mode, following its flips is the convention and is never a gap.
