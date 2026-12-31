Edit this source. `scripts/gen-skills.ts` mirrors the body into `<skills-plan>` and `pnpm skills:check`
detects drift. Keep it self-contained for standalone installs. Name sibling skills and omit links outside the skill.

Include it when a plan, preview, candidate list or findings report awaits an answer. Short acknowledgements
need no block. `test/isolation.test.ts` pins the expected carriers and compares them with the tags on disk.

<!-- plan:body -->

## Presenting the plan

Make every decision visible on first reading in a terminal. Give each item's ID and effect. Group the rest by kind with count, reason and command to list all. Never hide content behind tabs, `<details>` or other controls. This applies to messages only.
