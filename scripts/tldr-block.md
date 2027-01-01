Canonical rule for how a skill's run report opens. `scripts/gen-skills.ts` writes it inside each
such skill's `<skills-tldr>` element; `pnpm skills:check` fails if a copy drifts. Edit it here,
never in a skill.

Everything below is self-contained on purpose: a skill can be installed on its own, so it must not
link to another skill or to a file at the repo root — name the other skill instead.

Which skills carry it is decided by **what a skill hands back when its run ends**: an account of
what happened or what was found — counts, groups, held items, verdicts — read once and acted on. A
skill whose closing output is a plan awaiting a yes is not one of them; the plan block governs
that, and a plan already opens with what it proposes to do. `tldr` is the deliberate absence, and
not on the criterion: this frame is that skill's whole product, fixed in its own workflow, so
mirroring the block there would leave one skill holding two statements of one rule.

`test/isolation.test.ts` records the resulting roster and asserts it against the tags on disk,
because a skill that should carry the block and does not looks exactly like one that should not.

<!-- tldr:body -->

## Leading the report

Open with `## TL;DR` (`## Kurzfassung` in German). Give result, total, matching group counts,
actions or proposals, decision needed or none, unknowns and skipped checks. For zero results
name the scope in one line. Show each actionable item, grouping others by count, reason and list command.
