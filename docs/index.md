---
title: 'TitusKirch skills documentation'
description: 'What each skill does, how to install and invoke it, and how the skills work together.'
icon: 'lucide:house'
---

This repository publishes reusable agent skills for Claude Code, Codex, Cursor, OpenCode and other coding agents. Each skill is a folder with a `SKILL.md` that your agent reads, so you invoke a skill by asking for its job in plain words, or through your client's skill command.

These pages explain each skill from the user's side: what it is for, the smallest request that starts it, what you see, and what it never does. The skill's own `SKILL.md` and `REFERENCE.md` stay authoritative for the mechanics, and each page links to them.

## Getting started

::page-cards{path="/getting-started"}
::

## AI work loop

::page-cards{path="/ai-work-loop"}
::

## Issues and sessions

::page-cards{path="/issues-and-sessions"}
::

## Commits and releases

::page-cards{path="/commits-and-releases"}
::

## Repository upkeep

::page-cards{path="/repo-upkeep"}
::

## Writing

::page-cards{path="/writing"}
::

## Media and branding

::page-cards{path="/media-and-branding"}
::

## Configure and check

::page-cards{path="/configure-and-check"}
::

## Concepts

::page-cards{path="/concepts"}
::

## Contributing

::page-cards{path="/contributing"}
::

Every config key is in [`tituskirch-skills.schema.json`](https://github.com/TitusKirch/skills/blob/main/tituskirch-skills.schema.json). The skill layout and frontmatter contract are in [`skills/README.md`](https://github.com/TitusKirch/skills/blob/main/skills/README.md).
