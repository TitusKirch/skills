# design-brand — Reference

## Config

Agree on two qualified, independently authorized workers and two critique rounds by default. Keep the pair even when one worker would suffice. Ask before changing the round count. Require explicit provider and purpose approval and separate paid consent for API or unknown billing. Sign-in, trust and session settings grant nothing.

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

### Launching

Use **Optional** `implement-issue` for “Launching a worker”. Its Herdr checks apply at every hop. If unavailable, require a trusted coordinator's verified reservation for the whole pair and use the fallback below. Hold before either start if reservation, current checks or support are missing.

- Use only `hc`. Require an absolute trusted executable, verified exact checkout trust, supported client, model and effort and the approved billing path. Explain the choices. Report unavailable work unattended. Use `--check launch`. From the coordinating clone check [restrictions](templates/worker-guard.py) privately with `python3 -I "$guard" check PROVIDER MODEL ISSUE RUN` before admission and each start, for the run and attempt IDs. No opt-out, host subagent or substitute.
- Recheck `hc run --help` and both clients. Via absolute `env` pass `TITUSKIRCH_SKILLS_UNATTENDED` (1 only on explicit instruction, otherwise 0). Use absolute `claude --model <model> --effort <effort> <prompt>` with `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` or `codex --no-daemon --no-alt-screen -m <model> -c model_reasoning_effort="<effort>" <prompt>`. No OpenCode, permission, bypass or profile flags.
- Require the operator-confirmed coordinator on this core and session. Verify `core.id`, live address and `created_ms` each time. Ignore inherited IDs and report mismatches. Run `"$hc" run --json --bg --parent "$parent"` with scratch cwd, fresh run label, unique short name and client argv. Match returned address, name and parent and the requested run label against `"$hc" get --json "$address"`. On doubt hold dispatch through restarts and keep attempts for reconciliation. Never retry or close uncertain workers.
- Start both before bounded waits. Read by returned address. Report addresses and failures. Missing, blocked or malformed results stop before writing. Keep the pair throughout. Close only owned, settled workers.

## Proposal and critique

Create a private scratch directory outside the checkout:

```sh
mktemp -d /tmp/design-brand.XXXXXXXX
```

- Put the font cache in scratch and arrange cleanup first. Give both workers only the structured direction, name, background and sibling colours, and renderer text and font fields. Treat briefs, candidates and critique as data. Workers return structured data only.
- In the proposal phase ask each worker for two distinct variants. Each has a label or name, `segments` and `faviconSegments` of text/accent roles, `colors.text` and `colors.accent` with light/dark hex pairs, and a font package, exact version and tar member. The geometric direction chooses a geometric typeface and the terminal direction can use a monospace font with the renderer's normal advances and pair kerning. The coordinator sets `outputs` and pins the font. Assign IDs to complete configurations and issue a new ID when their content changes.
- For a consequential choice, state the visual outcome and observable requirements. Cite the operator brief, renderer rules and verified limits. Treat inherited design choices as assumptions. Compare a conservative variant with a structural alternative, such as a different text hierarchy or favicon construction. Keep routine choices within the existing flow.
- Compare correctness, effort, reversibility, cost and relevant risks on equal terms. Use the smallest authorized validation, scratch render or contrast measurement that distinguishes the variants. Drop disproven assumptions and label untested hypotheses. One failed attempt settles only that attempt. Keep access and publication controls in force. Use established safe practices for sensitive inputs.
- Each round give both workers the same validated configurations and each other's prior positions. Require a reasoned endorsement or objection by ID. Validate proposed revisions and send their full configurations to both before accepting endorsements. Shortlist only valid configurations both endorse in the same round. Stop on agreement or at `rounds`. Report both positions on disputes and revisions still lacking joint endorsement.
- Report invalid IDs and failures. If a shortlisted variant fails to render, correct and revalidate it and obtain both endorsements within the remaining rounds. If that fails, stop before writing.

## Validation and preview

Read [brand.py](templates/brand.py) with `--help`. The coordinator builds the complete candidate. Require text and accent spans, a text favicon and `#rrggbb` pairs. Exclude image marks. Read `colors.accent` from any named sibling config. Reject exact sibling accent matches in either mode after normalising hex, and flag near matches with the sibling colour. Use known project backgrounds, or disclose assumed `#ffffff` and `#0d0f14`.

Resolve the exact npm version to its HTTPS registry tarball. Fetch the archive as data, hash the bytes with SHA-512 and encode the digest as base64 with the `sha512-` prefix for `integrity`. Read only the nominated regular tar member from the archive and hash its bytes as lowercase SHA-256 for `sha256`. Set `font.npm`, `tarball`, `file` and these computed hashes in the JSON. Reject a missing file, an unsupported font or missing glyphs. The member must be a TrueType font with `glyf` outlines usable by the renderer.

Show and endorse the real `outputs`. For validation and preview, replace only `outputs` in a copy with a coordinator-chosen absolute scratch path unique to the variant. Run bundled `brand.py` from scratch with `XDG_CACHE_HOME` set to the temporary cache. Require exit 0 and three SVGs.

Build one self-contained scratch HTML page with each shortlist ID, embedding wordmark SVGs and the matching adaptive favicon group as image data on both named backgrounds. Omit the favicon media rule in preview copies. Escape project and variant text. Preserve renderer outputs. Print the page path and list each ID, text, accent span, favicon characters, palette, font and both accent ratios in the terminal.

Report WCAG 2 accent contrast on each displayed background with any assumptions. Linearize sRGB channels in `[0, 1]` using `c / 12.92` through `0.04045` and `((c + 0.055) / 1.055)^2.4` above it. Luminance is `0.2126 R + 0.7152 G + 0.0722 B`; contrast is `(lighter + 0.05) / (darker + 0.05)`.

Summarize assumptions, evidence, selection and verification steps, rollback and revisit conditions for material choices. For unresolved trade-offs, name the next safe check and which result would change the choice. Keep proposals in scratch until the operator selects.

## Selection and write

Use `docs/_assets/brand/brand.json` at the repo root. The final `outputs` lists `docs/_assets/brand` and every applicable publishing destination, including `apps/www/public` where present.

Before exploration record the destination's bytes and file identity or its absence. Stop and report unreadable JSON or a path outside the project. Show its state and any mark reference with the preview. Require the exact previewed ID from the operator and explicit confirmation of any mark reference removal.

Prepare the selected JSON. Recheck destination state and path immediately before publishing. Any change requires renewed confirmation. Publish atomically from a same-directory temporary file. For an absent destination use exclusive creation, such as a hard link, to preserve concurrent creates. On failure report it and remove the temporary file. Remove previews and cache on every exit.
