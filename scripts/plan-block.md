Edit this source. `scripts/gen-skills.ts` mirrors the body into `<skills-plan>` and `pnpm skills:check`
detects drift. Keep it self-contained for standalone installs. Name sibling skills and omit links outside the skill.

Include it when a plan, preview, candidate list or findings report awaits an answer. Short acknowledgements
need no block. `test/isolation.test.ts` pins the expected carriers and compares them with the tags on disk.

<!-- plan:body -->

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
