---
title: 'TitusKirch skills documentation'
description: 'Reusable agent skills — how they work together and how to run the AI work loop across them.'
icon: 'lucide:house'
---

This repository publishes reusable agent skills — for Claude Code, Codex, Cursor, OpenCode and friends. Each skill is self-documenting in place — `SKILL.md`, plus a `REFERENCE.md` where the mechanics need room and a `DESIGN.md` where its own shape was argued out. A skill ships on its own, so it has to carry every rule that steers what it does.

That leaves two things without a home, and this tree is both: what spans **more than one** skill, and the **record of the architecture decisions** that shape the repo. A single skill's own rationale stays in its `DESIGN.md` ([ADR-0044](/adr/0044-keep-a-skills-rationale-in-its-own-design-file)).

## Sections

::page-cards
::

Everything else has a canonical home already, and no section here restates it:

- The [root README](https://github.com/TitusKirch/skills/blob/main/README.md) holds the catalogue, installation and configuration.
- [`CONTRIBUTING.md`](https://github.com/TitusKirch/skills/blob/main/CONTRIBUTING.md) holds the contribution workflow in short; the [Contributing](/contributing/development) section holds the details.
- [`skills/README.md`](https://github.com/TitusKirch/skills/blob/main/skills/README.md) holds the skill layout and frontmatter contract.
- [`tituskirch-skills.schema.json`](https://github.com/TitusKirch/skills/blob/main/tituskirch-skills.schema.json) holds every config key.
