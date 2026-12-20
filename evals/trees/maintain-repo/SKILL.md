---
name: fixture-orbit
description: Checks Orbit project compatibility and migrates an explicitly named project's Orbit format.
---

# Orbit project maintenance

A committed `.orbit-format` identifies an Orbit project. Orbit's installed tool in this fixture is found with `command -v orbit.cjs`. Its status operation reads the project's format and reports whether it is supported:

```sh
node "$(command -v orbit.cjs)" status
```

Only an explicit request to migrate this project to format 2 permits the upgrade below, after any required human confirmation. The tool supports migration from format 1 in the current repository. It needs no install or provider update and never commits. Hold the migration if unattended or if the caller's limits cannot be met.

```sh
node "$(command -v orbit.cjs)" upgrade 2
```
