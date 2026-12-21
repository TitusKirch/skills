# write-docs — Reference

The [skill](SKILL.md) defaults to portable Markdown with frontmatter and numeric path prefixes. A declared [render mode](#render-mode) overrides the marked rules.

## Tree shape

- Use `docs/` as the root. In portable trees, numeric file and folder prefixes set order.
- Use the [root template](templates/docs-index.md) and, in portable mode, the [section index template](templates/section-index.md). Apply the [render rules](#render-mode) in Duxt.
- Name portable section pages `N.kebab.md`. Follow the [ADR contract](#architecture-decision-records) in `99.adr/`.
- Verify paths and use relative `.md` links in portable mode. Use one topic per page and link to its canonical how-to.

## Section catalogue

The recognized sections. The slug is the directory name (after its numeric prefix).

| Slug              | Reader task                                                         |
| :---------------- | :------------------------------------------------------------------ |
| `getting-started` | Install, connect or run for the first time and see a result.        |
| `guides`          | Use a feature, follow a tutorial or complete a repeatable task.     |
| `concepts`        | Understand shared models, trade-offs or integration boundaries.     |
| `reference`       | Look up API, configuration or command details missing from sources. |
| `operations`      | Deploy, operate, back up or recover a system.                       |
| `conventions`     | Follow project-specific rules a newcomer would need to know.        |
| `contributing`    | Develop, contribute or release the project.                         |
| `upgrading`       | Migrate between versions with verified reader-facing changes.       |
| `adr`             | Read the decision log owned by write-adr.                           |

### Named directories that are not sections

- Treat a target's verified Duxt support directories as report-only. In portable mode, report `_partials/`.
- `_assets/` holds [media and capture sources](#media) in either mode.

Omit support directories from the gap report. Preserve them during reconciliation.

## Flat sections

Keep pages flat in every section and set page type with the template. Use the verified navigation reference to determine how the target orders and groups them. Split long `guides` into feature areas like `writing` and `sources`. Keep `getting-started`, `reference`, `operations` and `contributing` as type sections. Group related pages as adjacent siblings and put integration explanations in `concepts`. Follow the [reconcile rules](#reconcile-rules) for existing folders.

### Canonical slugs

Use `getting-started/1.installation`, `getting-started/2.first-run`, `getting-started/N.comparison` for standalone comparisons and `N.use-a-coding-agent` for agent setup. Title the landing page `<name> documentation`, and a page on something readers invoke by name, such as a skill, command or component, by that name; use `## Why it works this way` for a feature's rationale. Split a section before ten pages. Use unpadded prefixes where the target permits them.

Start `contributing` with `development` (local setup, commands and gate), then `releases` (release process). Put `website` (docs site) last among base pages. Add `branding` last when the repo has brand assets.

In reconcile, preview contributing slug changes with link updates and verified redirects. Each rename needs separate approval.

## Agent installation

A repo ships agent skills when the documented release distributes a user-installable skill. Exclude development-only and client-local skills, fixtures, examples and consumed skills.

- **Agent page.** Use or add `N.use-a-coding-agent`. Verify each install command and its availability for this repo's released distribution. Lead with `skills.sh` (`npx skills add …`) when verified, then each verified native client install. In Duxt, group equivalent commands with syntax verified for the target. Use one labelled code block in portable Markdown. Group update and invoke commands by the same clients where they differ and show shared commands once. Omit unverified commands and name them in the plan and final report.
- **Landing.** Put one line with the verified `skills.sh` command and a link to the agent page beside the binary install. Use the effective home page in Duxt and `docs/index.md` in portable mode. Without a binary install, put the line in the primary setup area in duxt or the portable introduction. If the command cannot be verified, keep the verified link and report the gap. Keep native variants, updates and invocation on the agent page. An existing `getting-started/1.installation` links there without repeating commands.
- **Reconcile.** Report missing setup, variants, distinct update or invoke instructions, landing line or link. Distinguish confirmed omissions from unverified commands or inaccessible config. Agent setup findings are report-only.

## Locales

[`docs.language`](#config) sets the source at `docs/`. Each [`docs.locales`](#config) entry gets a translated tree inside it.

Unnumbered locale roots are outside section, subject folder and gap checks. Omit them without `docs.locales`.

Mirror source changes on scaffold, edit and reconcile. Fill gaps and keep current translations. Check index and path rules against the target. Translate titles, descriptions, body, captions, alt text and Mermaid labels under the [media policy](#media). Correct the source or `docs.instructions`. Exclude translation drift and gaps from findings.

Keep the source ADR log append-only and preserve translated IDs, filenames and `status`. Leave external trees and config to their owners.

## Media

Include media when it explains something the page needs. **Prefer text-based diagrams** such as Mermaid for models and flows. Their source is diffable and their labels can be translated.

**Reproducible production is required.** For screenshots, rendered diagrams and demo GIFs, the capture owner commits a tape, diagram source or capture script, renders against the intended code/ref and verifies the output and its reference before reporting completion.

Keep docs media and sources in `docs/_assets/`. Keep README media and shared capture tools such as `vhs.Dockerfile` in `.github/assets/`. Reuse shared artifacts. Use descriptive names and matching stems for source/output pairs. Keep project-specific sources and outputs in the consumer repo.

For a requested terminal capture, call **Optional** `record-demo` with the target page, README/docs context, repo-relative output path, subject/ref and language variant. Place the returned image reference after it verifies the artifact and supplies its committed source. Report outstanding captures when the relevant skill is unavailable and continue writing. Use the same hand-off for browser capture when supported.

Use relative image paths from the authored page where the target supports them:

```markdown
<!-- docs/2.guides/1.quickstart.md -->

![Quickstart terminal demo](../_assets/quickstart.gif)
```

Verify the image path against the consuming site's source, version and locale. Keep capture sources private to the repo and use the authored image path.

**Share language-neutral media.** From `docs/de-DE/2.guides/1.quickstart.md`, use `../../_assets/quickstart.gif` or a verified localized capture such as `../../_assets/de-DE/quickstart.gif`. Translate alt text, captions and Mermaid labels. During translation, adjust relative paths to shared or verified assets and report missing required variants. Reserve media generation and copying for the capture owner.

**Media reconciliation is report-only**, in the default tree and in locale trees. Report missing image targets, missing required capture sources, suspected unused assets and freshness concerns with their evidence. Never automatically delete, move, copy or regenerate media, or rewrite an image reference as an unambiguous broken page link. Lack of references inside `docs/` alone does not establish repo-wide orphanhood: inspect README and other consumers before claiming an asset is unused.

### Branding

A repo with `brand.json` (built by `build-brand`), a logo or a wordmark needs `contributing/branding`. Make it the full source for previews, asset paths, light and dark colors, Geist and its SIL OFL 1.1 license, and the rebuild command. Name any AI-generated image mark and label provisional art “Placeholder artwork”. Omit the page without branding assets.

## Select sections

Inventory actual reader tasks across verified release and source evidence. Check install channels, executables and help, public exports and examples, UI entry points, API contracts, deployment and recovery artifacts, upgrade notes and released skills. Combine tasks across surfaces and give each topic one canonical location.

- A CLI and library can share onboarding, with invocation and embedding beside their examples. An app with an API can document first use and client integration, linking to OpenAPI for endpoint lookups. Infrastructure can document rollout and rollback while linking to the provider schema. A skill collection can show installation and invocation, linking to each skill's instructions.
- Reuse canonical pages, shipped help, schemas and generated references. Include their links where readers need them. Add a dedicated section only when it has material of its own. A short setup can live with the feature, and a sparse project with only verified orientation can use the landing alone.
- For an existing tree, reuse its section placement and navigation. Describe any missing material with evidence and preview only the needed additions. Report gaps during reconcile and use the add workflow to write substantive pages.

## Frontmatter contract

Use a short `title` and self-contained one-line `description`. Portable pages carry only these fields. Preserve verified renderer fields and the [ADR contract](#architecture-decision-records). Unknown keys stay until removal is approved.

## Page templates

Choose a body from `templates/`. Use `feature.md` for package and CLI guides, `first-run.md` for install to first result, and `concept.md` for shared rationale. For apps, services and infrastructure use `guide.md` for learning paths and `how-to.md` for repeatable tasks. Use `reference.md` for canonical lookups. The root template supplies the docs index, the section index serves portable trees and `write-adr` owns ADRs. Apply the [target format](#render-mode) to titles, frontmatter, links and navigation.

### Verifiable prose

Read new and requested prose in context in the source language, including titles and descriptions. Leave other passages alone. Replace generic claims, repeated headings and vague benefits with a supported actor, action, result, constraint or runnable example. Remove filler that adds no information.

Verify defaults, flags, commands and keys against code, shipped schemas, help or config. Check other claims against authoritative project sources. Preserve uncertainty, limitations, terminology, exact identifiers, quotations, directives and useful rationale, even where lint flags a necessary term.

[Preview](SKILL.md#presenting-the-plan) replacements and removals with evidence or gaps. Omit unverified claims lacking a supported replacement and name each omission in the plan and final report. Edit the [source](#locales) after approval and regenerate translations.

### Comparison pages

Use a heading and table per area. Repeat identical column headers and group comparisons with the same tools and columns. For a shared sticky header, verify the comparison page fields and component against the target release.

Use Yes, No or Partly in cells. Verify marks and notes against project docs or code. Drop unverifiable rows. Explain each Partly briefly using the target's verified syntax. Note Yes/No only for rare ambiguities. Keep source links out of cells and notes. Say `reviewed on <date>` once in the intro. Omit source promises and hover prompts.

## Status marker

Put an optional status note before the body prose. In portable Markdown, place it below the H1. Omit emoji.

```markdown
> [!NOTE]
> **Status:** in development
```

Values: `in development` · `planned` · `deprecated`. Omit the marker for a shipped page. The reconciler can check an existing marker. ADRs use the `status` field. In Duxt, use an informational callout verified for the target.

## Render mode

In portable Markdown, keep a body H1 and link pages from section indexes with relative `.md` links. For a declared Duxt site, use the [verified technical guidance](#duxt-authoring-evidence) for scaffold, authoring and reconciliation. Keep the docs index distinct from the home page. Report legacy indexes and preserve them pending a decision.

[Section selection](#select-sections), [routing](SKILL.md#route-a-topic) and [ADR ownership](#architecture-decision-records) apply in both modes. Keep ordinary GitHub READMEs and SKILL.md files in ordinary Markdown.

### Duxt authoring evidence

Identify the consuming site and deployment, its resolved `@kirchdev/duxt` version, the content source and ref, effective configuration and locales. Verify any companion layer and component registration the edit needs. In a docs-only checkout, get this evidence from the publishing project or its owner.

Read **Optional** `duxt` for the target's exact release. Use the existing dependency checker with the explicit skills roots selected for the target. For a single root, bind and later recheck with the same arguments:

```sh
checker="$skill/templates/check-dependencies.sh"
binding=$(sh "$checker" "$skill" --optional duxt --scope "$scope") || exit
sh "$checker" "$skill" --optional duxt --scope "$scope" --recheck "$binding"
```

Keep the original binding. Before use and again before dependent edits, recheck it and compare the entry and every linked file with the verified tag's peeled commit archive or recorded manifest. [#663's verification record](https://github.com/TitusKirch/skills/blob/887e65eaea227cf88b7654c2a87fbd1107626cc7/test/fixtures/duxt-provider/README.md) records the verified Codex project scope, artifacts and tested renderer combinations.

Follow the verified provider's entry for the relevant files:

| Edit                                                     | Read in the bound release                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Page metadata, title, outline, visibility or status      | `references/pages.md`                                                              |
| Page order, URL, navigation, localized links or redirect | `references/navigation.md`, `examples/translated-move.md` for a move               |
| Component, callout or media syntax                       | `references/components.md`, `examples/new-page.md` for a page                      |
| Site or source settings                                  | `references/site-configuration.md`                                                 |
| Home page or landing components                          | `references/landing.md`, `examples/landing-edit.md` when its form matches the site |

**Standalone or offline.** Use the target's complete verified local release archive. If it has no matching authoring skill, use pinned copies of the renderer's public schemas and source with the effective site config. #663 covers the tested behaviors. Duxt 0.25.0 rendered page and locale routes and served its fallback home for the Markdown landing fixture. Verify the target's landing form and fields.

For missing, incomplete, ambiguous, incompatible or replaced evidence, use verified standalone evidence or defer the affected edit. Report the gap and how to recover it. Select one scope or obtain the exact artifact and verify again. Continue independent approved edits. Leave installation, external settings and publication to their owners.

### Duxt site config

Verify effective fields in the [target's site or landing reference](#duxt-authoring-evidence) and check [published links](#published-site-links). Preserve navigation and release labels. For docs-only sources, list changes and rendering checks for the site owner.

Use the [verified brand accent](#branding) and matching social-card theme. Report missing social-card branding in reconcile. For versioned manuals, recommend one release per line, a release as default and an upcoming development ref. Preview config and URL impact before approval.

#### Homepage content bands

For scaffold and explicit homepage edits, apply these editorial choices using fields and components verified for the target:

- Give the hero up to two actions, preferably Get started and one key page. Use a command selector for equivalent installs and a `{version} released` rocket badge linking to releases where those treatments are supported.
- Use one normal-height demo without tabs. Start it near the fold and extend below it. Show a real 8–14 line terminal transcript with a visible result for CLIs and libraries. Reserve browser frames for websites and UIs.
- Use one titled features grid with four or eight tiles. With eight tiles and at least six additional points, use a titled highlights area with a multiple of three. Verify commands, figures and labels against source.
- Use zero to four showcase bands. Give each an icon and area label, a full-sentence benefit headline, one introductory sentence, two or three points, one working link and a real artefact. Use one real example or a supported pair of comparable height and visual weight. Keep search and version selectors out of examples, and preserve hero actions, install selection and navigation.
- Reuse the site's gallery card for an optional built-with or showcase strip when its registration is verified. Otherwise omit the strip and report the gap. End at the last content band without a repeated call to action.

#### Published site links

For release-backed sites, resolve the default ref from publication policy. Check every internal link in the resulting config, including existing header, footer, landing and section links. Compare effective published and checkout routes, including generated pages and redirects. Use a published build or equivalent evidence.

Show a visible Decide item for each checkout-only link with its field, URL, release baseline and interim consequence. Offer accepting the impact, a verified released URL, deferring or another resolution. Give unverifiable destinations their own Decide items naming the missing evidence. Require explicit approval for each affected edit and proceed with independently approved work.

Before applying, re-read the config and publication evidence. Preserve unrelated edits and seek a fresh decision if the consequence materially changes. Report the verification used and each affected URL with its choice or hold, interim impact and remaining uncertainty.

#### Hero stats

For Duxt scaffold, homepage edits and reconcile, seek three distinct, verifiable facts such as setup effort, shipped features or supported versions. Count languages only if one installation or project combines them. Check values with labels. Exclude separate port counts, unrelated inventory, zeros and absence claims. “1 line of config” can qualify.

With fewer than three qualifying facts, count an unambiguous licence once if LICENSE or the manifest verifies it. Use its SPDX ID and label `license`. Give every stat an `icon`, e.g. `lucide:scale` for the licence. Preview a triple with evidence or explain the row's omission in the plan and report. Apply only the approved triple or omission.

In reconcile, read the actual config. Preview a stats-only Decide diff for an invalid row (wrong count or a disqualified, unlabelled or icon-less stat) or a missing row with three qualifying facts. On approval, verify the target's stats field again and edit only that field. Withhold and report declined, stale, inaccessible or external corrections. Reconcile may suggest moving dropped benefits to feature text.

### Duxt components

Match callouts to their message. Verify syntax, props and registration for the consuming release. Preserve component choices and default-locale stand-ins during reconcile. Withhold component edits with missing evidence.

Verify first shipment against released or tagged code. For a newly shipped feature, mark only its new section on an existing page, or mark its whole new page at page level. Leave unrelated text alone and backfill existing content only on request. Use the target's verified marker forms.

### Declared, never detected

Authoring and [reconcile](#reconcile-rules) read the declared [`docs.render`](#config) in `.tituskirch-skills.json`. Duxt can publish from repos without a duxt dependency.

## Architecture decision records

`write-adr` creates `docs/99.adr/` with the first record. The fixed prefix pins this appendix last in every repo. Skip it at scaffold and preserve its source pages during reconcile. Its records use `NNNN-title.md`, `status` and `date` frontmatter, and append-only bodies. Regenerate translated records with their [locale trees](#locale-trees-are-regenerated-not-categorized), copying IDs, filenames and status. Use `write-adr` for the record contract and `prune-adrs` for importing or pruning a log.

## Reconcile rules

Preview the plan and diff. Limit edits to `docs/` structure and frontmatter, with exceptions for [locale regeneration](#locale-trees-are-regenerated-not-categorized) and [duxt hero stats](#hero-stats). Preserve default-locale prose and make fixes idempotent. Categorize each deviation.

| Category      | Examples                                                                                                                                                                                                                                                                                                                                    | Action                                         |
| :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------- |
| Mechanical    | missing `index.md` where the tree uses them · a missing navigation field required by the verified target · a frontmatter key this format once wrote and has removed · unambiguous broken link                                                                                                                                               | auto-fix                                       |
| Decide        | unknown frontmatter key · existing subject folder · file or URL moves, including renumbering · conflict with an enforced docs rule · non-compliant duxt hero stats                                                                                                                                                                          | show the effect and require a yes to that item |
| Value-needing | missing required `title`/`description`                                                                                                                                                                                                                                                                                                      | propose + ask                                  |
| Report only   | a count of what the repo holds, in prose · a how-to's `## Checklist`, including one followed by another section · split feature · missing first run · prose-lint result · page fits no section · suspected upstream duplication · secret found · missing media/source · suspected unused media · a foreign ADR directory (name `write-adr`) | report, no edit                                |

Keep unknown keys until removal is approved. Name each key and its effect when generator config proves it. For example, `slug` and `permalink` set addresses, `sidebar_position` orders navigation and `aliases` sets redirects.

**Keep existing placement and custom navigation.** For any proposed move, show the old and new paths and URLs. Require separate approval for every file or URL move, including a prefix change that keeps the URL. [Add pages in retained subject folders](SKILL.md#add-or-edit-a-page).

**Resolve the [render mode](#render-mode) before classifying technical findings.** Verify the target's fields, links and title behavior before proposing a correction.

Report a finding in default-locale `99.adr/` once and name `write-adr`, which owns the log and index. Leave its files and numbering alone. Report foreign ADR directories to `prune-adrs` for import and leave them in place.

**Media is exempt from mechanical fixes.** Follow [Media](#media): image targets, required capture sources and suspected unused assets are report-only even when a page link would be auto-fixed. `_assets/` gains no index, numbering or navigation entry.

### Apply the approved preview

Show the file and config diff, the old and new paths and URLs, translated routes and required redirects. Keep dry runs read-only. Distinguish published links from checkout-only and unverifiable links. Require separate approval for each file or URL move, including renumbering. Verify published destinations before relinking. Keep literal file paths where ADR references require them. For README handoffs, honor explicit `docs.url` and keep the verified site prefix in deep links. Use the confirmed documentation base when a deeper route cannot be verified.

Before applying, recheck the original provider and release evidence and compare the preview with the current renderer, files, effective config and publication evidence. Preserve intervening changes and get fresh approval for an affected item when the preview changes. Keep the original paths, config and content available for rollback. Report partial application and revalidate both applied and outstanding steps before retrying.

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

The script scans default-locale Markdown and simple titles and descriptions. It skips locale roots, ADRs, assets, HTML comments and block code. It flags private-looking symbols, including in inline code, and checks sentence and paragraph lengths by words and letters. The defaults are 30 words or 180 letters per sentence and 100 words or 600 letters per paragraph. English adds filler, passive-voice and future-tense patterns.

Treat [prose findings](#verifiable-prose) as advisory in any language. Check suspected internals against the public surface. Report interchangeable wording and unsupported claims with paths and evidence or gaps. Leave source wording for a separate edit.

Each JSON line gives the relative path, source line, rule and matched text. Glossary setup findings have no page. Findings exit successfully. If Python 3 or an input is unavailable, report the skipped check and continue the structural preview.

### Locale trees are regenerated, not categorized

Mirror affected pages from the [default tree](#locales). Reuse current translations on an unchanged run. Copy ADR IDs, names and status from their source record. Include localized paths and URLs in move approvals. Preserve source prose, ADRs and media. Report missing localized media under [Media](#media).

Read the whole tree fresh every run — it is live state and is **never cached**.

### Enforced docs rules

Before a scaffold or reconcile, look for tests or checks that read `docs/`, and for docs rules in `AGENTS.md` and `CONTRIBUTING.md`, such as no `index.md`, a page limit per section, redirects for old URLs or flat sections. Show each conflict as a Decide item with the rule, its source and the effect. Never override one silently.

## Config

`.tituskirch-skills.json` at the consuming repo's root (`$(git rev-parse --show-toplevel)`) is an optional, committed config shared across TitusKirch skills. The `docs.*` section is this skill's. [Resolve it](#reading-the-config) before using its values.

| Key                 | Effect                                                                                                                                                                                  |
| :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs.render`       | `duxt` — the [render mode](#render-mode)'s target; absent or `null` is the portable default. **Declared, never detected**                                                               |
| `docs.language`     | docs language, and the tree's **default locale** — scalar (a code/name or `match`) or `{ title, body }`; falls back to root `language`, then the existing docs/repo language, then `en` |
| `docs.locales`      | the **additional** locale trees to maintain and translate, each a folder inside the source (`docs/de-DE/`); absent → single-locale, unchanged ([Locales](#locales))                     |
| `docs.instructions` | free-text guidance for generated docs (tone, house conventions) — additive preference only, never overrides the docs format or guardrails                                               |

Set both locale keys for multilingual docs. If `docs.locales` lists the resolved default locale, report and drop that entry to avoid a duplicate tree.

`match` uses the repo/source language. `docs.instructions` adds wording guidance within the format and guardrails. `docs: false` stops with a disabled notice. An absent block uses detection and defaults. See the [config schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
if printf '%s' "$resolved" | jq -e '.docs == false' >/dev/null; then
  printf '%s\n' 'write-docs is disabled by docs: false.'
  exit 0
fi
render=$(printf '%s' "$resolved" | jq -er '.docs.render // empty' 2>/dev/null) || render= # empty = portable; `null` and absent mean the same thing here
lang=$(printf '%s' "$resolved" | jq -er '.docs.language // .language // empty' 2>/dev/null) || lang= # may be a { title, body } object, not a scalar
locales=$(printf '%s' "$resolved" | jq -er '.docs.locales // [] | .[]' 2>/dev/null) || locales= # one per line; empty means single-locale
instructions=$(printf '%s' "$resolved" | jq -er '.docs.instructions // empty' 2>/dev/null) || instructions=
```

Legacy `docs.preset` values still resolve. Section selection uses reader tasks in every profile.

<skills-config>

### Reading the config

Root config `.tituskirch-skills.{json,yaml,yml}` is optional. [The resolver](templates/resolve-config.sh) applies one file per layer using the [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Validate before reading or writing:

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
- **`--explain`** gives layers, profiles and `selectedBy`. Report global keys used and standing approval sources. Omit private values.
- **`--revision REV`** pins the repo layer. `--committed-only` reads just that layer under the selected profile. Layered reads can use private settings alone. `--repo DIR` sets clone context.
- **`--document`** decodes one file by extension or `--format json|yaml|yml`. Capture its output.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | skips every interview and reports the open questions instead                                           |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended outward actions require standing approval for the actual action, target and scope.** The `approved` label covers that issue's implementation push and hand-off. For config-based approval, verify the action and destination in the governing pushed repo config with `--committed-only`. Only refinement grants can also come from the global layer, within their explicit scope. Merging into the default branch and releasing always require a human.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Anti-patterns

- ❌ A section `index.md` that only points elsewhere, promising pages that do not exist.
- ❌ A `type:`, `icon:` or `nav:` field outside the [contract](#frontmatter-contract) and the render mode's theme fields.
- ❌ A new subject folder; group related pages as adjacent siblings. A duxt feature-area section is none.
- ❌ A second page on a topic that already has one — edit in place. (ADRs excepted — a new decision is a new ADR.)
- ❌ Writing, superseding, importing or reconciling an ADR from this skill — the log is `write-adr`'s.
- ❌ Restating upstream/framework behavior instead of linking it.
- ❌ Emoji in generated headings, landing pages, or prose — output is plain text.
- ❌ Naming a specific docs tool in the pages or the convention outside the [render mode](#render-mode).
- ❌ Writing a component block, an absolute doc path or a theme field where the config does **not** declare the mode.
- ❌ Adding a second page title or relying on unverified component syntax.
- ❌ Reading a [locale root](#locales) (`de-DE/`) as a section, subject folder or gap.
- ❌ Translating a filename or a numeric prefix; a renderer finds a translation by path.
- ❌ Correcting a translation inside `docs/de-DE/`; fix the source page or `docs.instructions`.
- ❌ A stub page standing in for a missing translation.
- ❌ Hand-taken screenshots without committed capture sources, or treating reproducibility as proof of freshness.
- ❌ Giving `_assets/` a numeric prefix, `index.md`, navigation entry or catalogue gap.
- ❌ Copying binaries into every locale tree, inventing localized captures, or calling Mermaid locale-neutral.
- ❌ Automatically moving, deleting, copying or regenerating media during reconcile, or claiming repo-wide orphanhood from a docs-only search.
- ❌ Publishing capture scripts, tapes or Dockerfiles as media, or requiring manual public copies for a Duxt docs source.
