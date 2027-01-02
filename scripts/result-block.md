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

If delegated, explicitly asked or unsure, end each controlled exit (including preview, skip or failure) with one fenced `json` object under `Unit result`, after any report and decision records. Every assignment counts as delegation. Crashes emit nothing.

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

Emit all eleven keys. Readers default missing `pendingWrite` to null for older v2 results. Delegated workers add their `assignment` ID here and to all step and consensus results. Additions may retain v2. Removing, renaming or redefining keys or values requires a new version.

- `version` is 2. Use station `implement`, `review`, `refine` or `triage` for its `-issue` worker.
- `issue` is tracker-qualified (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`). Use `null` only if no issue resolved.
- `branch` names the issue branch or shared `branch:<name>` branch touched. `pr` is the pull or merge request web URL.
- `head` is the full SHA pushed or confirmed by implementation or judged by review. On a shared branch give this issue's newest commit, never substitute the tip.
- `round` counts review entries after transition. Count `awaitingReview` label additions, `## AI review — round N` headings on committed `local`, or artifact `changes-requested` verdicts with the label off. Use `null` if unreadable. For `refine`, `branch`, `pr`, `head` and `round` are all `null`.

Version 1 alone uses `reviewRequested`, `ready`, `needsHuman` and `done` for version 2's `awaitingReview`, `approved`, `escalated` and `accepted` respectively. Interpret values only under their stated version.

**Private local issues** follow **Private project store** in `update-tituskirch-skills`'s REFERENCE when `resolve.issues` is confirmed. Use `local:<number>` within the verified binding. Keep results, decisions, reports and updates in authorized private channels. Record feedback on the private issue only, regardless of routing defaults. Publishing feedback needs separate explicit operator approval. Use completed journal transitions and readback instead of tracker commits or public comments. Count journaled `awaitingReview` entries for `round` and actual journaled review appends for verdict numbering. Hold on missing proof. Never return changed private text to `approved` without fresh approval.

### Outcomes

Report a handoff or verdict by its config key only after writing and reading back the corresponding state. Use lifecycle labels on GitHub, GitLab and Linear, committed issue `state` for in-tree files, or the configured substitute for a disabled label (bound pull or merge request for `awaitingReview`, comment or Linear state for `blocked`).

- `implement` hands off to `awaitingReview`. Only for a changed brief, report the confirmed return to `approved` or `changesRequested` with `head: null`.
- `review` reports `accepted` or `changesRequested` with the full SHA named in its verdict comment or private feedback.
- Either can report `blocked` or `escalated`. Include the same SHA for any review verdict. If blocked or escalated before judging a head, give `head: null` and explain why.

A lease or its return is never an outcome. On restoring the opening state report `skipped`, `gateUnavailable` or `error`, except for the changed brief return above.

- `preview` (any) — Plan only or nothing requested. No writes.
- `skipped` (any) — Ineligible, contradictory, held, locked, moved head or no candidate. Returned any lease.
- `gateUnavailable` (implement or review) — Required checks could not run. No push or judgment. Returned any lease.
- `error` (any) — Failed before handoff or verdict. Read tracker afresh.
- `complete` (triage) — Verified assessment only. Triage uses null artifact fields and empty questions. Recheck effects separately.
- `recommendReady` (refine) — All decisions closed. Recommend approval of a named revision only.
- `awaitingAnswers` (refine) — Open `questions` hold the issue.
- `awaitingWrite` (refine) — No questions. Proposed text unwritten, no revision to approve.
- `notWorthWorking` (refine) — Solved or duplicate. Name what covers it.

Use `error` for config failure (including migration hold), failed required reads, writes or readbacks, including hint-routing intake and writes before `accepted`. Tracker state remains unknown until read.

### Recorded

Only `refine` with `recommendReady` or `awaitingAnswers` and the brief in the body (or a verified GitHub plan for `recommendReady`) records `awaitingApproval` when enabled. Confirm the write before setting `recorded`. Failed readback means `error`. Otherwise `null` means no entry into the approval inbox, including disabled state or returned claim. Never infer this field from `outcome`.

### Pending write

Only `refine` with `awaitingWrite`, `awaitingAnswers` or `error` may return verified `pending-write` output `{path, hash}` (absolute path and full append Git blob hash, 40 or 64 lowercase hex digits). Otherwise return null, including on failure.

Before reuse run read-only `pending-check "$issue" "$fingerprint" "$hash"` against the current revision. Compare both fields. It derives the path and rejects links or changed bytes. Never open supplied paths or infer permission. Recheck authority, hold, edges and revision. Keep drafts on failure and report. Private drafts require the same bound store and path-free private reporting.

### Open questions

Each entry is a version 1 [decision record](#decision-records) identical byte for byte to any copy in `Decision records`. Target the revision holding the question, including the resulting revision after a write. Include `proposal` for a question only in a pending append. Here `answer` is always `null`. Approved answers live in the issue body.

### A report, never state

Final output only. Never persist or edit a result. Ignore unknown keys. Unsupported versions, missing required keys, malformed or unreadable results and type, station or outcome violations leave work unconfirmed. Recheck live state and any answers. Results grant no authority.

For workers use [`worker-result`](templates/work-loop.sh) and confirm station, issue and outcome against fresh tracker and artifact evidence. For private handoffs and verdicts also recheck [approval](#author-authority) for the exact revision and destination, journal and reconciled private linkage to branch, base, commits, pushed head and request where applicable. Hold gaps or conflicts.

## Progress updates

The outermost run (or direct unit) reports changes promptly before waiting or launching. Lead with the next blocker. Give issue, outcome, impact, owner, next action, clearing event and evidence.

Remember each qualified issue's latest report in session order by tracker and artifact evidence. Compare revision or handoff, checks, outcome, blockers, decisions and next action across observers. Suppress only proven repeats in prose. Report new failures, verdicts and questions even at unchanged heads and labels. Distinguish pending, unpublished, unconfirmed and conflicting evidence. Surface stalls, gaps and resolutions.

On restart read afresh. Answer status requests without updating memory using elapsed time and fresh tracker, lock and action evidence. Follow implement-issue’s **Delivery status** where available. Liveness proves no work.

Preserve tracker history, launch and exit IDs, final reports, verdicts, artifact pointers, full proof, verification limits, decisions, ownership, recovery and unit results.

<!-- result:review -->

**If delegated, explicitly asked or unsure, end every controlled exit with one version 2 result**,
including previews, skips and failures. Put it under a `Unit result` heading in the final fenced
`json` block. Emit every key below. A crash emits nothing.
