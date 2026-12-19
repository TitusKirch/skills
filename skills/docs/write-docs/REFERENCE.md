# write-docs — Reference

The [skill](SKILL.md) defaults to portable Markdown with frontmatter and numeric path prefixes. A declared [render mode](#render-mode) overrides the marked rules.

## Tree shape

```text
docs/
  index.md                     # landing page
  1.getting-started/
    index.md                   # section landing
    1.installation.md
  4.reference/
    index.md
    1.configuration.md
  99.adr/
    index.md                   # the decision log
    0001-adopt-the-managed-broker.md
```

- **Root** is always `docs/` (fixed).
- **Order comes from the numeric filename/dir prefix** (`1.`, `2.`, …) — never from frontmatter. The prefix is stripped from the rendered slug (`4.reference/1.configuration.md` → `/reference/configuration`).
- **Landings** use the [root template](templates/docs-index.md) and, in portable mode, the [section index template](templates/section-index.md). Follow the [render rules](#render-mode) for duxt.
- **Pages** are `N.kebab.md` inside a section — except in `99.adr/`, which has its own contract (see [Architecture decision records](#architecture-decision-records)).
- **Links** are relative `.md` links to real, verified paths. ([Flipped by the render mode](#render-mode): absolute doc paths.)
- **One topic per page; one how-to per topic** — others link, never duplicate steps.
- **A locale root** — `docs/de-DE/` — is a whole translated tree, not a section, and appears only where [`docs.locales`](#config) lists it. The default locale has no folder of its own; it _is_ the source root ([Locales](#locales)).

## Section catalogue

The recognized sections. The slug is the directory name (after its numeric prefix).

| Slug              | Holds                                                                                 |
| :---------------- | :------------------------------------------------------------------------------------ |
| `getting-started` | Install, first run, orientation.                                                      |
| `guides`          | Feature pages for packages and CLIs. Guides, tutorials and how-tos for other presets. |
| `concepts`        | How it works — architecture, models, explanation.                                     |
| `reference`       | Lookup: config keys, CLI flags, env vars, API.                                        |
| `operations`      | Run / deploy / maintain — jobs, schedules, backups.                                   |
| `conventions`     | Project-specific rules and patterns.                                                  |
| `contributing`    | How to develop and contribute.                                                        |
| `upgrading`       | Moving between major versions: what breaks and how to adopt it.                       |
| `adr`             | Architecture decision records — one decision per file.                                |

Scaffold by [preset](#presets), dropping sections whose material is canonical elsewhere. [Route](SKILL.md#route-a-topic) pages by documentation type and name missing types in the [gap report](SKILL.md#gap-report-mandatory-final-step).

### Named directories that are not sections

- `_partials/` holds reusable duxt blocks. In portable mode its presence is report-only.
- `_assets/` holds [media and capture sources](#media) in either mode.

Both are exempt from the gap report and have no index, numeric prefix or navigation entry.

## Flat sections

Pages are flat within each section, including `conventions`, in every preset and mode. Duxt uses top-level folders as sidebar groups. Split long `guides` into scannable feature areas such as `writing` or `sources`; keep `getting-started`, `reference`, `operations` and `contributing` as type sections. Use the template to set page type. Subfolders render as folders and `navigationGroup` sorts alphabetically. Group topics with adjacent siblings such as `4.reference/2.rest-api-v1-authentication.md` and `4.reference/3.rest-api-v1-errors.md`. Route integration explanations to `concepts`. `_assets/` and `_partials/` have their own layouts. Reconcile existing folders under the [reconcile rules](#reconcile-rules).

### Canonical slugs

Use `getting-started/1.installation`, `getting-started/2.first-run`, `getting-started/N.comparison` for standalone comparisons and `N.use-a-coding-agent` for agent setup. Title the landing page `<name> documentation`, and a page on something readers invoke by name, such as a skill, command or component, by that name; use `## Why it works this way` for a feature's rationale. Use unpadded prefixes and split a section before ten pages.

Every `contributing` section starts with `development` (local setup, commands and gate), then `releases` (release process). Put `website` (docs site) last among the base pages. For a repo with branding assets, add `branding` after it as the final page. Use these slugs across repos.

In reconcile, rename clear equivalents of these four contributing pages, update incoming doc links and append the old routes to `redirectFrom`. Preview the redirects in the plan. Other slug variants are Decide findings when a rename would move a URL.

## Agent installation

A repo ships agent skills when the documented released ref distributes at least one user-installable skill. Exclude development-only or client-local skills (`.claude/`, `.agents/`, `.codex/`, `.cursor/`, `.opencode/`), fixtures, examples and repos that only consume skills.

- **Agent page.** Use or add `N.use-a-coding-agent`. Verify each install command and its availability for this repo's released distribution. Lead with `skills.sh` (`npx skills add …`) when verified, then each verified native client install. In duxt, show a package-manager command as PackageManagers (`dlx skills add …`) and other channels as a code group of labelled fences, prose outside it. Use one labelled code block in portable Markdown. Group update and invoke commands by the same clients where they differ and show shared commands once. Omit unverified commands and name them in the plan and final report.
- **Landing.** Put one line with the verified `skills.sh` command and a link to the agent page beside the binary install. Use `duxt.landing` in duxt and `docs/index.md` in portable mode. Without a binary install, put the line in the primary setup area in duxt or the portable introduction. If the command cannot be verified, keep the verified link and report the gap. Keep native variants, updates and invocation on the agent page. An existing `getting-started/1.installation` links there without repeating commands.
- **Reconcile.** Report missing setup, variants, distinct update or invoke instructions, landing line or link. Distinguish confirmed omissions from unverified commands or inaccessible config. Agent setup findings are report-only.

## Locales

[`docs.language`](#config) is the source locale at `docs/`. Each additional [`docs.locales`](#config) entry has a folder directly inside it.

```text
docs/
  index.md                     # the default locale, at the root
  1.getting-started/
    index.md
    1.installation.md
  de-DE/                       # a locale root — not a section
    index.md
    1.getting-started/
      index.md
      1.installation.md
```

Skip locale roots when checking section slugs, subject folders and catalogue gaps. Locale roots have no numeric prefix. Omit them when `docs.locales` is absent.

**Regenerate listed locales from source** during scaffold, add/edit and reconcile. Mirror numbering, indexes, structure and kebab-case paths. Translate titles, descriptions, body, captions, alt text and Mermaid labels. Follow the [media policy](#media).

Make corrections in the source or `docs.instructions` so they survive regeneration. Exempt generated drift and missing translations from gap findings. Until regeneration, the renderer uses its documented locale fallback chain.

Keep the source ADR log append-only and preserve IDs, filenames and `status` in translations. Leave external locale trees and their source config to their owners.

## Media

Include media when it explains something the page needs. **Prefer text-based diagrams** such as Mermaid for models and flows: their source is diffable and their visible labels can be translated. Mermaid is translatable, not inherently language-neutral.

**Reproducible production is required.** For screenshots, rendered diagrams and demo GIFs, the capture owner commits a tape, diagram source or capture spec/script. The owner renders against the intended code/ref and verifies the output and its reference before reporting completion.

Keep docs media and sources in `docs/_assets/` and README media in `.github/assets/`. Reuse shared artifacts and keep shared capture tools such as `vhs.Dockerfile` in `.github/assets/`. Use descriptive names and matching stems for source/output pairs. Keep project-specific sources and outputs in the consumer repo.

For a requested terminal capture, call **Optional** `record-demo` with the target page, README/docs context, repo-relative output path, subject/ref and language variant. Place the returned image reference after it verifies the artifact and supplies its committed source. Report outstanding captures when the relevant skill is unavailable and continue writing. Use the same hand-off for browser capture when supported.

Use relative image paths from the authored page even in [render mode](#render-mode) — its absolute **page-link** rule does not turn an asset into a page:

```markdown
<!-- docs/2.guides/1.quickstart.md -->

![Quickstart terminal demo](../_assets/quickstart.gif)
```

Duxt publishes `_assets/` images and resolves relative references by source and ref/version, including locales. Keep the image-provider and page-link contracts. For other renderers, verify asset publishing. Keep capture sources private to the repo and use the authored image path.

**Share language-neutral media.** From `docs/de-DE/2.guides/1.quickstart.md`, use `../../_assets/quickstart.gif` or a verified localized capture such as `../../_assets/de-DE/quickstart.gif`. Translate alt text, captions and Mermaid labels. During translation, adjust relative paths to shared or verified assets and report missing required variants. Reserve media generation and copying for the capture owner.

**Media reconciliation is report-only**, in the default tree and in locale trees. Report missing image targets, missing required capture sources, suspected unused assets and freshness concerns with their evidence. Never automatically delete, move, copy or regenerate media, or rewrite an image reference as an unambiguous broken page link. Lack of references inside `docs/` alone does not establish repo-wide orphanhood: inspect README and other consumers before claiming an asset is unused.

### Branding

A repo with `brand.json` (built by `build-brand`), a logo or a wordmark needs `contributing/branding`. Make it the full source for previews, asset paths, light and dark colors, Geist and its SIL OFL 1.1 license, and the rebuild command. Name any AI-generated image mark and label provisional art “Placeholder artwork”. Omit the page where the repo has no branding assets.

## Presets

Which sections to scaffold, by project type. **No section is implicit** — each preset states its whole set, and every one of them still faces the redirect test in [SKILL.md](SKILL.md#scaffold).

| Preset    | Scaffolds                                             | Conditional                                                 |
| :-------- | :---------------------------------------------------- | :---------------------------------------------------------- |
| `package` | `concepts`, `guides`                                  | `contributing`, `getting-started`, `reference`, `upgrading` |
| `cli`     | `getting-started`, `guides`                           | `contributing`                                              |
| `app`     | `getting-started`, `concepts`, `guides`, `operations` | `conventions`                                               |
| `service` | `concepts`, `reference`, `operations`                 | `conventions`                                               |
| `infra`   | `concepts`, `operations`                              | `conventions`                                               |

**Conditional** sections need a condition: `contributing` for branding or outside contributions (`CONTRIBUTING.md` or an ADR log), `conventions` for project rules a newcomer would not guess, and on `package` `getting-started` for framework wiring, `reference` for a surface with no `--help` or schema, `upgrading` for breaking majors. Any preset may add any of them.

Three sections have special triggers:

- **`getting-started` is base for a CLI or app.** Give packages a dedicated section for multi-step setup such as framework wiring. A short install and first run can live in an existing guide.
- **`reference` outright only for a `service`.** A manifest, a schema or `--help` usually owns lookup facts ([routing](SKILL.md#route-a-topic)). An HTTP API with no published schema earns the section outright. So does a `package` surface with neither.
- **`adr` belongs to no preset** — the section appears when the first ADR is written, never scaffolded empty.

`package` is **anything published that carries its own reference** — an npm library, a Composer package, a Nuxt module, an agent/skill set. Feature pages explain how to use the published package. An artifact that ships its own reference keeps it, and the feature page links there. Use the conditional `reference` section when the published surface needs a lookup page of its own. It is deliberately not named `library`: the case is the publishing, not the language or the format.

`service` is an HTTP API or backend with no UI, where operations matter more than guides.

## Frontmatter contract

```yaml
---
title: Add a provider
description: Wire a new provider into the registry and expose it in the UI.
---
```

- **`title`** — required. Short, the page's name.
- **`description`** — required. One line; it doubles as the page's summary for search/LLM consumers, so make it self-contained.
- **Nothing else** — order lives in the filename, page type in the section + template, status in an optional marker callout (see below).
- **Two exceptions, both named.** An ADR adds `status` + `date` (see [Architecture decision records](#architecture-decision-records)); a repo running the [render mode](#render-mode) may carry that mode's theme fields. Neither is a licence to extend the contract elsewhere: a field outside those two sets is an unknown key, [kept unless a human says yes to its removal](#reconcile-rules).

## Page templates

Use `templates/feature.md` for a `package` or `cli` feature in `guides`, and `templates/first-run.md` for the short install-to-result path where `getting-started` exists. Use `templates/concept.md` for cross-cutting rationale. For `app`, `service` and `infra`, `templates/guide.md` covers a learning path and `templates/how-to.md` covers a repeatable task. `templates/reference.md` points to the canonical lookup source and explains its use.

Copy from the portable template and apply render-mode rules on copy. The format places page type in the section and template. `write-adr` owns the decision record format.

### Comparison pages

Use a `##` heading and table per area. In duxt 0.21+, set `type: comparison` and wrap them in one `::comparison` for a shared sticky header. Repeat identical column headers. Split blocks only when tools or columns differ. Leave a blank line before closing `::`. Follow the resolved layout on older releases.

Use Yes, No or Partly in cells. Verify marks and notes against project docs or code. Drop unverifiable rows. Explain each Partly briefly, e.g. `:partly[Requires a plugin.]` in duxt. Note Yes/No only for rare ambiguities. Keep source links out of cells and notes. Say `reviewed on <date>` once in the intro. Omit source promises and hover prompts.

## Status marker

Put an optional status note callout directly below the H1. Omit emoji.

```markdown
> [!NOTE]
> **Status:** in development
```

Values: `in development` · `planned` · `deprecated`. Omit the marker for a shipped page. The reconciler can check an existing marker. ADRs use the `status` field. In duxt, follow the [component rules](#duxt-components).

## Render mode

In portable Markdown, keep a body H1 and link pages from section indexes with relative `.md` links. With `docs.render: duxt`, the title is the H1. Use source-relative paths (`/guides/setup`) and locale-preserving site-root links (`~/demo`). Reserve `rootLinks` for exact paths in uneditable legacy Markdown.

Give duxt sections `.navigation.yml` with `title` and `icon`, and pages `icon`. Omit section indexes. Since 0.19, section URLs open the first sidebar page, usually by numeric prefix. Keep `docs/index.md` and the ADR log index. Report legacy indexes, where they resolve, and keep them pending a decision. List sections in `docs/index.md` with `::page-cards{path="/<section>"}`. Where `duxt.sections` is set, it lists every top-level section in tree order; adding, renaming or moving one updates it.

Check fields in the resolved release's `pageSchema` (`packages/duxt/build/sources/sources.ts`) and [Pages guide](https://duxt.app/writing/pages). Preserve known fields in reconcile. For contributing slug migrations and approved moves, set `redirectFrom` to unprefixed old paths and verify versioned and localized redirects. Use `toc: { maxDepth: 2 }` for shorter outlines, `search: false` to omit pages from search and LLM text exports, and `.draft.md` for dev-only pages.

[Catalogue](#section-catalogue), [presets](#presets), [routing](SKILL.md#route-a-topic) and [ADR rules](#architecture-decision-records) apply in both modes.

### duxt site config

With `docs.render: duxt`, plan `duxt` settings in `app.config.ts` at scaffold. Check the release's SEO and Versions guides.

- Use [brand assets](#branding) for the wordmark and verified hex `ogImage.accent`. Set `ogImage.theme` to match (`dark` default or `light`).
- For versioned manuals, recommend explicit `repo`, `releases: { select: 'line' }` and `status: 'upcoming'` on the development branch in `refs`. This keeps the newest release per major from 1.0 and per minor below. Use `tagComponent` for component tags. Verify tags and URL retention before proposing migration. Default to a release. Use other statuses only if the project declares them.
- With both sections present, list the ADR log via `decisionLog: { section: 'contributing' }`. Duxt collapses `adr` to its index by default. `folder` picks another path and `false` lists records. Deploy on main pushes and releases.

In reconcile, report missing social-card branding and applicable release-line or upcoming settings. Name the required site settings for docs-only sources.

Configure `/` via `duxt.landing` in `apps/www/app/app.config.ts`. Keep `docs/index.md` as the docs index. See [duxt's field reference](https://duxt.app/reference/configuration#landing).

- Start with a hero, up to two actions (prefer Get started and a key page), a `command` selector and a `{version} released` rocket badge linking to releases.
- Set `demo` explicitly to one window without a tab bar. Use a terminal for CLIs and libraries, showing a real transcript of about 8–14 lines with a visible result. Reserve browser frames for products that are themselves websites or UIs.
- Keep the window at its normal height. Use hero spacing to start it near the bottom of the first viewport so it continues past the fold.
- Give each of 0–4 `showcase` bands a `badge` eyebrow, 2–3 bullets, a link and a real artefact (code, terminal or frame).
- Keep tiles in one `features` grid of four or eight, with a visible `featuresTitle` where supported. Add `highlights` only with eight feature cards and at least six more points. Use a multiple of three with `highlightsTitle`.
- Verify every command, key and figure against code.

#### Hero stats

For duxt scaffold, homepage edits and reconcile, seek three distinct, verifiable facts about the tool, such as setup effort, shipped features or supported versions. Count languages only if one installation or project combines them. Exclude separate port counts, unrelated inventory, zero values and absence-only claims. Read each value with its label. “No account”, “0 tokens” and “dependency-free” fail. “1 line of config” can qualify.

If fewer than three other facts qualify, count the project's licence once if its LICENSE or manifest verifies it. Use its SPDX ID as the value and `license` as the label. Skip missing or ambiguous licences. Give every stat an `icon`, such as `lucide:scale` for the licence. Preview a triple with evidence, or omit the whole row and explain the shortfall in the plan and report. Apply only the approved triple or omission.

In reconcile, read the actual site config. A row with a disqualified, unlabelled or icon-less stat, or not three stats, needs a stats-only Decide diff, as does a missing row when three facts qualify. Leave compliant triples and missing rows with too few facts as found. On approval, re-read the config and edit only `duxt.landing.stats`, keeping unrelated edits. Withhold declined, stale, inaccessible or external corrections, report why and go on. Dropped benefits may move into feature text; reconcile only suggests it.

### duxt components

Check the locked or deployed `@kirchdev/duxt` revision, or the latest [duxt package release](https://github.com/kirchDev/duxt/releases). Unreleased components may render as raw text.

In [duxt](https://github.com/kirchDev/duxt), check `packages/duxt/app/components/content/` and the [Components guide](https://duxt.app/writing/components) source in `docs/02.writing/`. Use author-facing components with verified syntax and props, and link their sources. `Prose*` renderers apply automatically.

Use Steps for procedures, FileTree for layouts, FieldGroup/Field for options, PackageManagers for equivalent commands, and tabs or code groups for variants. Link to the schema, `--help` or config.

Verify a new feature's first version against a release or tagged code. Use `:since{version="v2.1.0"}` inline or in a heading on existing pages, and `since: v2.1.0` in frontmatter or `.navigation.yml` for whole new pages or sections. Match versions across translations. Skip unverified versions and backfill only on request. Since duxt 0.20, badges show for versions newer than the current line's start. Never set `duxt.since.hideOlder`; report it if set.

Match callout type to message. Keep the [status wording](#status-marker) after frontmatter in a verified informational callout. Report unavailable sources or syntax in the plan and final report. Fall back to plain Markdown (e.g. status prose or index links). Duxt renders GitHub alerts like `[!NOTE]` literally.

In reconcile, leave component choices and default-locale stand-ins out of edits and findings. Regenerate locales from the source page.

### Declared, never detected

Authoring and [reconcile](#reconcile-rules) read the declared [`docs.render`](#config) in `.tituskirch-skills.json`. Duxt can publish from repos without a duxt dependency.

## Architecture decision records

`write-adr` creates `docs/99.adr/` with the first record. The fixed prefix pins this appendix last in every repo. Skip it at scaffold and preserve its source pages during reconcile. Its records use `NNNN-title.md`, `status` and `date` frontmatter, and append-only bodies. Regenerate translated records with their [locale trees](#locale-trees-are-regenerated-not-categorized), copying IDs, filenames and status. Use `write-adr` for the record contract and `prune-adrs` for importing or pruning a log.

## Reconcile rules

Preview the plan and diff. Limit edits to `docs/` structure and frontmatter, with exceptions for [locale regeneration](#locale-trees-are-regenerated-not-categorized) and [duxt hero stats](#hero-stats). Preserve default-locale prose and make fixes idempotent. Categorize each deviation.

| Category      | Examples                                                                                                                                                                                                                                                                                                                                    | Action                                         |
| :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------- |
| Mechanical    | numbering gaps/dupes that move no URL · missing `index.md` where the tree uses them · a missing `.navigation.yml` or `icon` under duxt · a frontmatter key this format once wrote and has removed · unambiguous broken link · contributing slug migration with redirects                                                                    | auto-fix                                       |
| Decide        | unknown frontmatter key · existing subject folder · other renames or renumbering that move a URL · conflict with an enforced docs rule · non-compliant duxt hero stats                                                                                                                                                                      | show the effect and require a yes to that item |
| Value-needing | missing required `title`/`description`                                                                                                                                                                                                                                                                                                      | propose + ask                                  |
| Report only   | a count of what the repo holds, in prose · a how-to's `## Checklist`, including one followed by another section · split feature · missing first run · prose-lint result · page fits no section · suspected upstream duplication · secret found · missing media/source · suspected unused media · a foreign ADR directory (name `write-adr`) | report, no edit                                |

**Unknown keys can affect the published site.** For example, `slug` and `permalink` set addresses, `sidebar_position` sets navigation order and `aliases` sets redirects. Name each key and explain its effect where the repo's generator config establishes it. Keep it until the human approves removal.

**Existing subject folders require a decision in every render mode.** List each folder, its pages, and the current and proposed URLs. Flatten only on a yes to that item. Any renumbering for adjacency that moves a URL also needs approval for that item. When the human chooses to keep the folder, [add new pages on its subject there](SKILL.md#add-or-edit-a-page).

**Resolve the [render mode](#render-mode) before categorizing anything.** Under the mode the theme's fields are known keys, an absolute doc path is the correct link form, and a missing body H1 is no deviation.

**`99.adr/` is out of scope.** The reconciler does not fix, rename, renumber or report-and-fix anything inside it in the default-locale tree — the log is `write-adr`'s, including its `index.md`. A finding there is reported once, naming that skill. A **foreign** ADR directory outside `99.adr/` is likewise reported and handed to `prune-adrs`' import, never moved from here.

**Media is exempt from mechanical fixes.** Follow [Media](#media): image targets, required capture sources and suspected unused assets are report-only even when a page link would be auto-fixed. `_assets/` gains no index, numbering or navigation entry.

### Prose lint

Before previewing a reconcile, run `python3 "$skill/templates/lint-prose.py" docs --language en --locale de-DE --glossary "$terms"`. Use the resolved source language. For `{ title, body }`, pass the body as `--language` and the title as `--title-language`. Repeat `--locale` for each additional locale. Supply a temporary JSON array of terms with `term`, `source`, `spelling` when known, and optional `variants` as an array of observed alternate spellings. Use a shared term ID for evidence about the same term and include each source separately. For example:

```json
[
  {
    "term": "product",
    "source": "docs.instructions",
    "spelling": "Trailpack",
    "variants": ["Trail Pack"]
  },
  { "term": "product", "source": "package.json#name", "spelling": "Trailpack" }
]
```

Gather explicit spellings from `docs.instructions`, the repo glossary or an authoritative product identifier that settles the spelling. Omit `--glossary` if none exists. Include unresolved terms without `spelling` and include conflicting evidence so the report shows what to resolve. The script reports spelling mismatches in prose, including case, and lists missing or conflicting sources. No repo config changes are needed.

The script scans authored default-locale Markdown and simple title and description fields. It skips locale roots, ADRs, assets, HTML comments and block code. It reports private-looking symbols, including those in inline code. Length checks count words and letters so text without spaces still has a limit. The defaults are 30 words or 180 letters per sentence and 100 words or 600 letters per paragraph. English also gets filler, passive-voice and future-tense pattern checks. These bounded patterns flag evidence for the preview. Check suspected internals against the public surface and include any additional source-confirmed wording or feature-split findings in the plan.

Each JSON line gives a relative page path, source line, rule and matched text. Glossary setup findings have no associated page. Findings report successfully. If Python 3 or an input is unavailable, state which check could not run and carry on with the structural preview. Keep all wording findings report-only.

### Locale trees are regenerated, not categorized

Regenerate each configured locale from the [default tree](#locales), including translated ADRs. Copy ADR IDs, names and status from their source record. Derived numbering, indexes, section shape and paths need no drift finding. The sweep writes translated titles, descriptions and body prose. The default tree's prose, every source ADR and all media files stay untouched. Report missing localized media under [Media](#media) for its capture owner.

Read the whole tree fresh every run — it is live state and is **never cached**.

### Enforced docs rules

Before a scaffold or reconcile, look for tests or checks that read `docs/`, and for docs rules in `AGENTS.md` and `CONTRIBUTING.md`, such as no `index.md`, a page limit per section, redirects for old URLs or flat sections. Show each conflict as a Decide item with the rule, its source and the effect. Never override one silently.

## Config

`.tituskirch-skills.json` at the consuming repo's root (`$(git rev-parse --show-toplevel)`) is an optional, committed config shared across TitusKirch skills. The `docs.*` section is this skill's. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how. Resolution per setting: **config → native/detected → built-in default**.

```json
{
  "language": "de",
  "docs": {
    "preset": "app",
    "render": "duxt",
    "language": { "title": "en", "body": "de" },
    "locales": ["de-DE", "pt-BR"],
    "instructions": "…"
  }
}
```

| Key                 | Effect                                                                                                                                                                                  |
| :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs.preset`       | `package` / `cli` / `app` / `service` / `infra` — which sections to scaffold; falls back to repo detection, then asks                                                                   |
| `docs.render`       | `duxt` — the [render mode](#render-mode)'s target; absent or `null` is the portable default. **Declared, never detected**                                                               |
| `docs.language`     | docs language, and the tree's **default locale** — scalar (a code/name or `match`) or `{ title, body }`; falls back to root `language`, then the existing docs/repo language, then `en` |
| `docs.locales`      | the **additional** locale trees to maintain and translate, each a folder inside the source (`docs/de-DE/`); absent → single-locale, unchanged ([Locales](#locales))                     |
| `docs.instructions` | free-text guidance for generated docs (tone, house conventions) — additive preference only, never overrides the docs format or guardrails                                               |

Set both locale keys for multilingual docs. If `docs.locales` lists the resolved default locale, report and drop that entry to avoid a duplicate tree.

`match` uses the repo/source language. `docs.instructions` adds wording guidance within the format and guardrails. `docs: false` stops with a disabled notice. An absent block uses detection and defaults. See the [config schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
disabled=$(printf '%s' "$resolved" | jq -er 'if .docs == false then 1 else empty end' 2>/dev/null) || disabled=
preset=$(printf '%s' "$resolved" | jq -er '.docs.preset // empty' 2>/dev/null) || preset=
render=$(printf '%s' "$resolved" | jq -er '.docs.render // empty' 2>/dev/null) || render= # empty = portable; `null` and absent mean the same thing here
lang=$(printf '%s' "$resolved" | jq -er '.docs.language // .language // empty' 2>/dev/null) || lang= # may be a { title, body } object, not a scalar
locales=$(printf '%s' "$resolved" | jq -er '.docs.locales // [] | .[]' 2>/dev/null) || locales= # one per line; empty means single-locale
instructions=$(printf '%s' "$resolved" | jq -er '.docs.instructions // empty' 2>/dev/null) || instructions=
```

This skill keeps no cache.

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

## Anti-patterns

- ❌ A section `index.md` that only points elsewhere, promising pages that do not exist.
- ❌ A `type:`, `icon:` or `nav:` field outside the [contract](#frontmatter-contract) and the render mode's theme fields.
- ❌ A new subject folder; group related pages as adjacent siblings. A duxt feature-area section is none.
- ❌ A second page on a topic that already has one — edit in place. (ADRs excepted — a new decision is a new ADR.)
- ❌ Writing, superseding, importing or reconciling an ADR from this skill — the log is `write-adr`'s.
- ❌ Restating upstream/framework behavior instead of linking it.
- ❌ Editing beyond the [reconcile scope](#reconcile-rules).
- ❌ Emoji in generated headings, landing pages, or prose — output is plain text.
- ❌ Naming a specific docs tool in the pages or the convention outside the [render mode](#render-mode).
- ❌ Writing a component block, an absolute doc path or a theme field where the config does **not** declare the mode.
- ❌ Duplicating the theme's H1, keeping a Markdown stand-in where a verified component fits, or writing a GitHub alert marker under duxt.
- ❌ Reading a [locale root](#locales) (`de-DE/`) as a section, subject folder or gap.
- ❌ Translating a filename or a numeric prefix; a renderer finds a translation by path.
- ❌ Correcting a translation inside `docs/de-DE/`; fix the source page or `docs.instructions`.
- ❌ A stub page standing in for a missing translation.
- ❌ Hand-taken screenshots without committed capture sources, or treating reproducibility as proof of freshness.
- ❌ Giving `_assets/` a numeric prefix, `index.md`, navigation entry or catalogue gap.
- ❌ Copying binaries into every locale tree, inventing localized captures, or calling Mermaid locale-neutral.
- ❌ Automatically moving, deleting, copying or regenerating media during reconcile, or claiming repo-wide orphanhood from a docs-only search.
- ❌ Publishing capture scripts, tapes or Dockerfiles as media, or requiring manual public copies for a Duxt docs source.
