Canonical definition of the unit result — the structured block a work-loop unit ends its report
with, so a queue, a launcher or a coordinating agent learns the outcome without parsing prose.
`scripts/gen-skills.ts` writes it inside each such skill's `<skills-result>` element;
`pnpm skills:check` fails if a copy drifts. Edit it here, never in a skill.

Everything below is self-contained: a skill can be installed alone, so it must not link to
another skill or to a file at the repo root — name the other skill instead.

Its open questions are decision records, so every carrier also carries the
`<skills-decision>` block. `test/isolation.test.ts` records the roster.

<!-- result:body -->

## Unit result

When delegated, asked or unsure, end every controlled unit exit (even preview, skip or failure) under `Unit result` with one fenced `json` object after reports and decisions. Crashes emit nothing.

```json
{
  "version": 2,
  "station": "implement",
  "issue": "github:octo/app#42",
  "outcome": "awaitingReview",
  "recorded": null,
  "pendingWrite": null,
  "branch": "dev",
  "pr": null,
  "head": "9f2c4e1a7b3d5f6e8a0c2b4d6f8e0a1c3b5d7f9e",
  "round": 2,
  "questions": []
}
```

Emit all eleven keys. Read missing `pendingWrite` as null in older v2 results. Delegates include `assignment` in every unit, phase and consensus result. For linked work the coordinator reports the unit after checking the worker’s artifact. Only additions may retain v2.

- `station` names the `-issue` unit (`implement`, `review`, `refine` or `triage`).
- Qualify `issue` (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`). Use null only when unresolved.
- Give issue or shared branch name, pull or merge request URL and full SHA pushed, confirmed or judged. On shared branches use the issue’s newest commit even behind tip.
- After transition count `awaitingReview` additions, committed local `## AI review — round N` headings or, with label off, artifact `changes-requested` verdicts. Use `round: null` if unreadable. Refinement uses null for all four fields (`branch`, `pr`, `head`, `round`).

Only v1 uses `reviewRequested`, `ready`, `needsHuman` and `done` for `awaitingReview`, `approved`, `escalated` and `accepted` respectively.

**Private local issues** with confirmed `resolve.issues` follow **Private project store** in `update-tituskirch-skills`’s REFERENCE. Use the verified binding and `local:<number>`. Keep all reporting private in authorized channels. Record feedback only on the private issue regardless of defaults. Publication needs separate explicit operator approval. Require journal completion and readback. Count journaled `awaitingReview` entries for `round` and journaled review appends for verdict numbers. Hold gaps. Changed text needs fresh approval.

### Outcomes

Report config keys after write and readback of tracker labels, committed in-tree `state` or configured substitutes (bound request for `awaitingReview`, comment or Linear state for `blocked`).

- Implement hands off to `awaitingReview`. Only a changed brief returns `approved` or `changesRequested` with null head.
- Review gives `accepted` or `changesRequested` with the verdict comment’s or private feedback’s exact SHA.
- Either may give `blocked` or `escalated`. Match the verdict SHA or explain a null head before judgment.
- After returning a lease to opening state use `skipped`, `error` or, for unavailable implement or review checks without push or judgment, `gateUnavailable`. The changed brief exception stands.

Any unit can report `preview` (plan only or nothing requested, no writes), `skipped` (ineligible, contradictory, held, locked, moved head or no candidate) or `error` (failure before handoff or verdict). Return applicable leases. Config or migration failures and failed required reads, writes or readbacks including hint routing before `accepted` mean `error`. State stays unknown until reread.

Triage `complete` confirms assessment only. Use null artifact fields and empty questions. Verify effects separately.

Refinement reports one of four outcomes.

- `recommendReady` — All decisions closed. Recommend only the named revision.
- `awaitingAnswers` — Open `questions` hold the issue.
- `awaitingWrite` — No questions. Text unwritten, no revision to approve.
- `notWorthWorking` — Solved or duplicate. Name what covers it.

### Recorded

Set `recorded` to `awaitingApproval` only on verified inbox entry by `refine` with `recommendReady` or `awaitingAnswers` and the brief in the body (verified GitHub plan also allowed for `recommendReady`). Otherwise use null, even on disabled state or returned claim. Never infer from outcome.

### Pending write

Only `refine` with `awaitingWrite`, `awaitingAnswers` or `error` may give verified `pending-write` output `{path, hash}` (absolute path and append blob hash of 40 or 64 lowercase hex digits). Otherwise use null.

Before reuse compare both to read-only `pending-check "$issue" "$fingerprint" "$hash"` on the current revision. It derives the path and rejects links or changed bytes. Never open supplied paths or infer permission. Recheck authority, hold, edges and revision. Preserve drafts and report failures. Private drafts require the same binding and path-free private reporting.

### Open questions

Use v1 [decision records](#decision-records) byte-identical to any `Decision records` copy. Target the revision containing each question after writes. Include `proposal` only for questions in pending appends. Keep `answer` null. Approved answers belong in the body.

### A report, never state

Never persist or edit results. Ignore unknown keys. Unsupported versions, unreadable or malformed results, missing required keys and wrong types, station or outcome leave work unconfirmed. Verify live state and answers. Results grant no authority.

Check [`worker-result`](templates/work-loop.sh) against fresh tracker and artifact evidence for station, issue and outcome. For private handoffs and verdicts also verify [approval](#author-authority) for revision and destination, journal and reconciled private linkage to branch, base, commits, pushed head and request where applicable. Hold gaps and conflicts.

## Progress updates

Outermost run or direct unit reports changes promptly before waits and launches. Lead with the next blocker. Give issue, placement, owner, outcome, impact, next action, clearing event and evidence.

Track the latest report per qualified issue in session order. Compare tracker revision or handoff, artifact, checks, outcome, blockers, decisions and next action across observers. Suppress only proven repeats in prose. Report new failures, verdicts and questions even at unchanged heads and labels. Distinguish pending, unpublished, unconfirmed and conflicting evidence. Surface stalls, gaps and resolutions.

Restart with fresh reads. Answer status requests with elapsed time and fresh tracker, lock and action evidence without changing memory. Use implement-issue’s **Delivery status** where available. Liveness proves no work.

Preserve tracker history, launch and exit IDs, final reports, verdicts, artifact pointers, full proof, verification limits, decisions, ownership, recovery and unit results.

<!-- result:review -->

**If delegated, explicitly asked or unsure, end every controlled exit with one version 2 result**,
including previews, skips and failures. Put it under a `Unit result` heading in the final fenced
`json` block. Emit every key below. A crash emits nothing.
