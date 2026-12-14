---
name: design-brand
metadata:
  summary: Explores and previews text wordmarks and favicons for a human to choose.
description: Invoke manually only. Design a text wordmark and favicon for a project. Two configured models propose and cross-critique brand.json variants, then show rendered light and dark previews so the operator can choose which config to write.
allowed-tools:
  - Read
  - Write
  - Bash(mktemp -d /tmp/design-brand.XXXXXXXX)
---

# design-brand

1. **Resolve the pair.** Read [Config and launching](REFERENCE.md#config) and validate the dedicated consensus entry and launcher before either start.
2. **Get the brief.** Take the project name and a direction: typographic, terminal/monospace or geometric type. All three use characters, colour and a font. Take sibling colours as hex values, an explicit empty list or from operator-named `brand.json` paths. Ask for missing brief inputs when attended. Snapshot the destination.
3. **Explore with two models.** Start both in parallel and run [proposal and critique](REFERENCE.md#proposal-and-critique). Report both positions on disputed variants. With no shortlist, offer another exploration.
4. **Preview.** Follow [Validation and preview](REFERENCE.md#validation-and-preview). Print the temporary HTML path and full terminal list before asking for a pick.
5. **Get a selection.** Wait for an explicit candidate ID in an attended run. If it drops an existing image mark reference, require explicit confirmation of that removal with the selection. If unattended or cancelled, report that no selection was written.
6. **Write once.** Follow [Selection and write](REFERENCE.md#selection-and-write). Report the path and offer `build-brand` as an optional next step. If absent, give the path for a later build. Leave artwork, generated SVGs, staging and commits alone. Clean up on every exit.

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

Open [REFERENCE.md](REFERENCE.md) before launching the pair, when validating a proposal for the shortlist, and before publishing the chosen configuration.
