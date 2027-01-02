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

Emit all keys. Extend v2 only by addition. Missing `pendingWrite` in older v2 means null. Delegates add `assignment` to unit, phase and consensus results. Linked coordinators verify artifacts and report units.

- `station` names `implement`, `review`, `refine` or `triage`.
- Qualify `issue` (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`). Use null only when unresolved.
- Give branch, PR/MR URL and full pushed, confirmed or judged SHA. On shared branches use the issue’s newest commit even behind tip.
- Count `awaitingReview` additions after transition, local committed `## AI review — round N` headings or, with label off, artifact `changes-requested` verdicts. Null if unreadable. Refinement leaves `branch`, `pr`, `head` and `round` null.

Only v1 uses `reviewRequested`, `ready`, `needsHuman` and `done` for `awaitingReview`, `approved`, `escalated` and `accepted` respectively.

**Private local issues** with confirmed `resolve.issues` follow **Private project store** in `update-tituskirch-skills`’s REFERENCE. Use the verified binding and `local:<number>`. Keep all reporting private in authorized channels. Record feedback only on the private issue regardless of defaults. Publication needs separate explicit operator approval. Require journal completion and readback. Count journaled `awaitingReview` entries for `round` and journaled review appends for verdict numbers. Hold gaps. Changed text needs fresh approval.

### Outcomes

Use config keys after write and readback of labels, committed `state` or configured substitutes (bound request for `awaitingReview`, comment or Linear state for `blocked`).

- Implement gives `awaitingReview`. Only a changed brief gives `approved` or `changesRequested` with null head.
- Review gives `accepted` or `changesRequested` with the exact public or private verdict SHA.
- For `blocked` or `escalated` match the verdict SHA or explain null before judgment.
- Otherwise a lease returned to opening state means `skipped`, `error` or `gateUnavailable` (implement or review checks unavailable, no push or judgment).

All units allow `preview` (plan or no request, no writes), `skipped` (ineligible, contradictory, held, locked, moved head or no candidate) and `error` (failed before handoff or verdict). Return applicable leases. Config, migration or required read, write or readback failures including hint routing before `accepted` mean `error`. Reread to establish state.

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

Results grant no authority. Never persist or edit them. Ignore unknown keys. Hold unsupported, unreadable, malformed, incomplete or mistyped results and wrong stations or outcomes. Recheck live state and answers.

Match [`worker-result`](templates/work-loop.sh) station, issue and outcome to live tracker and artifact. For private handoffs or verdicts verify [approval](#author-authority) for revision and destination, journal and reconciled linkage to branch, base, commits, pushed head and request as applicable. Hold gaps and conflicts.

## Progress updates

Before waits or starts the outer run or direct unit promptly reports changes. Lead with blockers. Give issue, placement, owner, outcome, impact, next action, clearing event and proof.

Track reports per qualified issue in session order. Across observers compare revision or handoff, artifact, checks, outcome, blockers, decisions and next action. Suppress only proven repeats in prose. Report new failures, verdicts and questions even with unchanged heads and labels. Distinguish pending, unpublished, unconfirmed and conflicting evidence. Report stalls, gaps and resolutions.

Reread on restart. For status give elapsed time and fresh tracker, lock and action evidence without updating memory. Use implement-issue’s **Delivery status** where available. Liveness proves no work.

Preserve tracker history, launch and exit IDs, final reports, verdicts, artifact pointers, full proof, verification limits, decisions, ownership, recovery and unit results.

<!-- result:review -->

**If delegated, explicitly asked or unsure, end every controlled exit with one version 2 result**,
including previews, skips and failures. Put it under a `Unit result` heading in the final fenced
`json` block. Emit every key below. A crash emits nothing.
