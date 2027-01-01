# Which limits stop authorized work?

**Initial inventory for [#1050]. Final conclusion pending.** On [dev at e296aefc](https://github.com/TitusKirch/skills/tree/e296aefc3ccf2a5ae5ce04bea2549e8491c5a051), an ordinary implementation drain refuses the eleventh start. The same helper completes a selected list of twelve in one drain. An explicit ten-start request leaves exactly two items pending, even after restart. A successful batch alone would miss both distinctions.

This snapshot changes no policy or runtime. Linked plans cover some changes. [#1050] remains open for the [outstanding checks](#outstanding-checks-on-1050) and post-landing replays. No later proposal, approval or accepted review counts as behavior on this revision. The [parent plan][#1038] requires verified host capabilities, portable fallbacks and the same authority, privacy, cost, review and ownership checks throughout.

**Update on 2027-01-01.** After [the scheduling change](#scheduling-on-2e1a0ff1), ordinary implementation and triage both reached twelve starts. Explicit limits still held. The [issue write recheck](#issue-writes-on-28058f60) confirmed the 50-try cutoff in local allocation. The original findings below describe the 2026-12-31 baseline. See the [rechecks](#recheck-on-2027-01-01) and [seven open checks](#still-open-on-1050).

## What was checked

[Discovery](../../scripts/gen-skills.ts#L369) returned **57 skills**. I searched their entry points, references, tracker recipes, templates, shared sources, [settings](../../tituskirch-skills.schema.json), [records](../../tituskirch-skills.records.schema.json), examples and tests for numbers, written counts, time units, retries and ordering terms such as “one at a time”, “before”, “until” and “serial”. I followed selection through admission, settlement and resume. Links below resolve within the checkout. Use the pinned tree for historical line numbers.

**Replay** denotes a local experiment or test against the pinned source. **Trace** denotes inspection of a path or a worked example, including instructions that have no executable enforcement. No live provider load, launch, merge, paid eval or publication was needed. **Keep** states what the bound protects and what permits progress. An issue link identifies remaining work, with gaps called out separately.

## Admission and recovery

- **Ordinary versus selected work.** [Implementation](../../skills/work/implement-issue-queue/SKILL.md#L56), [review](../../skills/work/review-issue-queue/SKILL.md#L81) and [refinement](../../skills/work/refine-issue-queue/SKILL.md#L178) call [rolling admission](../../skills/work/implement-issue/COORDINATION.md#L62). [Preview](../../scripts/work-loop.sh#L2490) can return `finish` with candidates still waiting at the supplied cap. [Reporting](../../scripts/work-loop.sh#L2354) takes the smaller of ten and the stage ceiling. [Admission](../../scripts/work-loop.sh#L2603) applies that drain limit only to unbound selection. Replay in [task-allowance](../../test/task-allowance.test.ts#L323) and [the renewal case](../../test/task-allowance.test.ts#L1319) gives `drainLimit` for item 11, then cumulative use 11 under a new drain on the same task. The [paired replay below](#paired-replay) binds the whole ordered list. [#1037] owns removing the implicit stop in both callers and helper. Recheck arrivals separately from finite scope, including a late return after a quiet query.
- **Triage.** [Batch selection](../../skills/work/triage-inbox/SKILL.md#L47) feeds [the inbox walk](../../skills/work/triage-inbox/REFERENCE.md#L234) and the same `task admit`. One directly named issue bypasses the batch. The tenth assessment consumes the ordinary walk allowance, including report-only work. [Replay](../../test/task-allowance.test.ts#L553) preserves the drain across interruptions. [Cursor cases](../../test/triage-inbox-recipes.test.ts) resume on the saved page, skip covered revisions and wrap. Exit 4 signals remaining discovery. Zero and preview preserve the cursor. [#1037] owns the default ten, [#1032] concurrent assessments. Keep revision coverage and the one restart from newest on a rejected saved cursor. A second read failure leaves the position available for recovery.
- **Explicit limits and costs — keep.** [Schema](../../tituskirch-skills.schema.json#L165) and [task transaction](../../scripts/work-loop.sh#L2734) distinguish absent `taskAllowance` from the request, `work.cap` per stage and `triageInbox.cap`. The tightest applicable balance governs. Reopening the ledger narrows ceilings and retains charges. [Tests](../../test/task-allowance.test.ts#L620) cover disabled stages and stricter committed limits. A slot becoming free grants no new allowance. Reconcile outstanding IDs, honor holds and require authority for any expansion. [Effort replay](../../test/work-loop-effort.test.ts#L419) stops on a failed proof repeated unchanged, permits “fixed lockfile” once and rejects the same evidence after another failure. Unknown prior use under a hard limit also stops. Resume with verified history or authorized renewal and fresh evidence.
- **Pressure — mixed.** [Pressure checks](../../scripts/work-loop.sh#L2405) run at preview and [reservation](../../scripts/work-loop.sh#L2531). [Rolling tests](../../test/rolling-admission.test.ts) distinguish a fresh numeric zero (blocked), unknown or expired capacity (one single start only from reconciled idle within known limits) and a successful provider read without a count. Only the implementation/review queue exception uses the latter to allow up to two occupied slots, subject to tighter caps and current local resources. [Linked queues](../../test/task-allowance.test.ts#L884) compete for the last slot. Keep mutexes, atomic pairs and all member proofs. Unknown telemetry supplies no spare capacity. Wait for fresh measurements, released occupancy or reconciliation. A throttle requires retry time or explicit clearance, fresh samples and a successful idle probe. A [failed probe](../../test/task-allowance.test.ts#L1094) keeps the hold.
- **Missing adaptive behavior.** Trace of that same branch shows no successful-overlap history keyed by provider **and** account. Expiring a capacity sample only makes it unknown. The throttle probe cannot demonstrate probing on history expiry. [#1037] OQ-1 **b**, decided 2026-12-31 at 01:29:56 UTC, supersedes a fixed fallback. Recheck matching fresh overlap, mismatched account/provider, expiry and cold probing against present headroom, pressure, throttling and explicit limits. [#1031] owns fitting work across queues and [#1032] the refinement and triage paths. [#1026] is escalated. Its shared resource policy remains unresolved here.
- **Dependency submissions.** [merge-deps](../../skills/repo/merge-deps/SKILL.md#L51) also runs under [maintenance](../../skills/repo/maintain-repo/SKILL.md#L119). [Creation and target narrowing](../../scripts/work-loop.sh#L2740) each substitute five when [the cap](../../tituskirch-skills.schema.json#L686) is absent. Replay with a disposable Git repository and six distinct patch assessments, one submission ID each, used `task begin`, `admit`, `reserve-merge` against the full target SHA, duplicate reserve, `resolve-merge queued`, then `merged` and `finish`. Omitted local/target caps gave 6 assessments and 5 submissions, local 6 with target omitted gave 6 and 5, both 6 gave 6 and 6. Replays returned `pending` before settlement. [Keep](../../test/task-allowance.test.ts#L1252) uncertain reservations until reconciled, count queued through landed once and free a proved refusal. [#1037] owns both substitutions. Assessment and remaining capacity never authorize a merge.

## Guidance and scheduling

- **Refinement.** Trace the [evidence rounds](../../skills/work/refine-issue/REFERENCE.md#L227) with four independent open decisions, each unlocked by settling the preceding one. After three productive rounds the fourth still goes to the human. Repeating unchanged evidence stops on the first unproductive round. [Consensus](../../skills/work/refine-issue/COORDINATION.md#L44) stops after two crosses or two draft checks even if a discrepancy shrinks each time. [#1037] owns progress and cycle detection in all three paths. A → B → A can fit the numeric limit without proving cycle recognition. Keep independent confirmation and withhold mismatches. By contrast [four questions](../../skills/work/refine-issue/REFERENCE.md#L267) in a [decision round](../../skills/work/decide/SKILL.md#L56) only group the interview. A fifth waits for the next round and prerequisites, with free answers and deferral preserved.
- **Review — keep.** [Review history](../../skills/work/review-issue/REFERENCE.md#L491) deduplicates head and blocker set. Trace A → B → A over distinct heads under unchanged scope. Returning A escalates even if other defects disappeared. A same-head poll supplies no progress. Distinct remaining defects may continue after independently verified fixes within effort. Unreadable history needs proof. [Retired settings](../../scripts/resolve-config.sh#L579) hold for explicit reconciliation. [#1049] owns compatibility work.
- **Maintenance.** [One step at a time](../../skills/repo/maintain-repo/SKILL.md#L115) and [one worker](../../skills/repo/maintain-repo/REFERENCE.md#L351) serialize even an independent read and an isolated major trial. This is a prose trace. No timing experiment establishes safe overlap. [#1041] owns removing unnecessary order. Keep dependency order, shared lockfile exclusion, post-merge refresh and a clean, verified commit before integrating the next write. Missing commit capability leaves the first changing step uncommitted. [Schedule](../../skills/repo/maintain-repo/templates/schedule.sh#L86) uses 7 days for dependency work and 30 otherwise. [Replay](../../test/maintain-schedule.test.ts) distinguishes held work from failures still due and keeps updates eligible when merges exhaust. Keep this opt-in cadence. A relevant commit, elapsed interval or explicit forced step can make work due.
- **Repository supervision.** [Rounds](../../skills/work/supervise-repo/REFERENCE.md#L98) prioritize review, implementation and refinement. [The caller](../../skills/work/supervise-repo/SKILL.md#L83) serializes when measurement or individual completion events are missing. Keep one owner and a safe fallback until isolation and observations are verified. Refill after settlement. [#1031] and [#1037] own the blanket fallback. [#1014] tracks the wider effort, [#1022] owns watcher integration and [#1023] comparative trials. There is no Captain entry in this catalog. Competing supervisors, migration and cross-host recovery remain unverified.
- **Workspace visits.** [Preview](../../skills/work/supervise-workspace/REFERENCE.md#L30) suggests 10 starts and 14,400 seconds per repository and 72 hours overall. [Validation](../../skills/work/supervise-workspace/templates/workspace.py#L176) expects confirmed inputs. [Dispatch](../../skills/work/supervise-workspace/templates/workspace.py#L417) and [visit preflight](../../skills/work/supervise-repo/templates/visit.py#L200) preserve the tightest limits across restarts. [Five-repo replay](../../test/workspace-mixed.test.ts) resumes without replaying a charge. [Ceiling cases](../../test/workspace-ceiling.test.ts) permit due upkeep at a start ceiling before expiry. Keep one pass or due step per turn, yield with remaining work, reconcile survivors and require fresh authority for expansion. [#1037] owns the suggestions. OQ-2 **a** retains sequential visits under [ADR-0068](../../docs/99.adr/0068-confirm-one-sequential-workspace-run.md) pending [#1048] proof of cross-clone ownership and shared capacity. [#1033] isolation alone cannot supply it.

## Waiting, sampling and safety

- **Review CI.** [The reducer](../../skills/work/review-issue/templates/ci-state.jq#L8) takes the earliest of anchor plus timeout (600 seconds by default), previous deadline and current deadline. [The CLI](../../scripts/work-loop.sh#L3589) also uses 600. [Review](../../skills/work/review-issue/REFERENCE.md#L939) waits on missing or pending evidence. [Late CI](../../skills/work/review-issue/REFERENCE.md#L995) requires a matching timeout-only escalation and fresh evidence. Replay with the offline `review-fresh-ci` fixture distinguishes a new attempt and moved head from progress on the existing one. [#1037] owns resumable observation past 600. Recheck delayed green at 601 seconds with an unchanged head and a moved-head control. Silence proves no check result.
- **Release.** [Discovery](../../skills/repo/release/SKILL.md#L81) polls about every 20 seconds. [Checks](../../skills/repo/release/REFERENCE.md#L294) preserve the earlier end across resume. [Publication](../../skills/repo/release/REFERENCE.md#L179) needs positive tag and release evidence for each component. [Each wait](../../tituskirch-skills.schema.json#L650) defaults to 600 seconds. Keep explicit timeouts, earlier operator deadlines and revalidation. Trace a wake on a changed SHA. The old observation cannot authorize a merge. [#1043] owns event support and restart for release checks, [#1037] the broader waits. Verify discovery, check and publication separately after landing, including unsupported watches and lost replies.
- **Locks — keep.** [Wait](../../scripts/worklock.sh#L98) yields after at most 27 sleeps of up to 20 seconds so the [caller](../../skills/work/implement-issue/REFERENCE.md#L955) can refresh locks and repeat with the same start. [Watch](../../scripts/worklock.sh#L342) samples at most ten seconds apart. [Supervisor observation](../../skills/work/supervise-repo/REFERENCE.md#L172) caps a slice at 300 seconds. Wake on movement, release or the earlier deadline. [Store edits](../../skills/work/issue/trackers/local.md#L77) serialize through a short wait of about a minute for a confirmed change. [Replay](../../test/worklock.test.ts#L299) distinguishes a held one-hour stamp, an orphan at five hours under the 14,400-second default and unreadable stamps held live. A stale record alone never proves exit. Only witnessed matching recovery or authorized cleanup can release ownership. [Push overtaking](../../test/worklock.test.ts#L708) after a window names affected gates for rerun. A gate cannot force past a push.
- **Launch and reads — keep.** [The guard](../../scripts/worker-guard.py#L519) checks for a receipt every second for up to 240 seconds by default. [Late and lost replies](../../test/worker-acceptance.test.ts#L61) require binding and settlement. Giving up before acceptance requires a fresh authorized start after reconciliation. Trace [guard subprocesses](../../scripts/worker-guard.py#L182) (60 seconds), [visit discovery](../../skills/work/supervise-repo/templates/visit.py#L87) (30), [installation Git inspection](../../skills/meta/update-tituskirch-skills/templates/installation.py#L308) (5) and [alert inspection](../../skills/repo/triage-security/templates/alerts.py#L33) (60 and 10). These bound individual reads. Resolve the unavailable input and reread it before relying on it. No elapsed time establishes an empty list or grants another write.
- **History and reporting.** [Commit](../../skills/repo/atomic-commit/REFERENCE.md#L13) and [PR](../../skills/repo/pull-request/REFERENCE.md#L99) observations expire at 259,200 seconds. [Replay](../../test/atomic-commit-recipes.test.ts#L102) drops history at three days while retaining a matching rule hint. The surrounding guidance still requires current rules, HEAD and window checks. Keep advisory windows (80 subjects for scope use, 200 for vocabulary), fresh templates and explicit refresh. [#1045] owns replacing age alone with actual input invalidation. [#947] investigates duplicate writing. A cache hit cannot show which draft a host used. Mixed-host generation counts remain unmeasured. Keep the separate [issue catalog](../../skills/work/issue/REFERENCE.md#L183) refresh at about three days, binding change or explicit refresh. [Loop reports](../../skills/work/report-loop/SKILL.md#L33) default to the preceding seven days and [CI analysis](../../skills/repo/optimize-ci/REFERENCE.md#L267) shows a 20-run sample. Change the reporting period or comparison set to answer a wider question.
- **Exploration and verification — keep.** [Direct exploration](../../skills/repo/explore-behavior/SKILL.md#L18) budgets 50 attempted actions or five minutes including controls and replay. [Supervised admission](../../skills/work/supervise-repo/templates/explore.py#L91) clamps both to tighter limits. [Replay](../../test/supervise-repo-explore.test.ts) holds interrupted attempts until cleanup and reuses a completed build/scope. [Model checking](../../skills/repo/model-check/SKILL.md#L18) requires a finite claim and reports exhaustion separately from cutoff. [Isolation](../../scripts/verify-run.sh#L31) defaults to 900 wall seconds, 1,800 CPU seconds, 32,768 MiB address space, 4,096 processes/threads and 1,024 MiB per file. An overrun needs a suitably provisioned isolated rerun. [Test timing](../../test/run.ts#L19) rechecks slow unlisted files alone against 10 seconds in CI. Speed up or explicitly classify the slow path. Neither limit proves product failure.
- **Storage inspection — keep.** The [scratch evidence reader](../../scripts/work-loop.sh#L1504) skips files larger than 8 MiB when looking for run records. This bounds parsing costs. A larger file supplies no proof of completion or safe deletion. Retain the data until ownership and completion can be verified separately.
- **Other scope controls — keep.** [Dependency age](../../skills/repo/update-deps/REFERENCE.md#L272) follows project policy (4,320 minutes here). Wait for eligibility and reassess. [Branch age](../../skills/repo/prune-branches/SKILL.md#L55) over 90 days changes classification only. Deletion still requires protection checks and consent. [One self-update](../../skills/meta/update-tituskirch-skills/SKILL.md#L76) avoids recursive replacement. Reload on the next run. [Repository records](../../skills/meta/update-tituskirch-skills/REFERENCE.md#L68) serialize shared state. Recheck before the next write. [Discovery](../../skills/meta/update-tituskirch-skills/templates/installation.py#L512) inspects three levels beneath hidden roots plus explicit client paths. Keep discovery scoped to avoid walking unrelated trees such as plugin caches. For deeper layouts, [supply the additional scope and verify discovery in a fresh session](../../skills/meta/update-tituskirch-skills/SKILL.md#L86) before relying on coverage. [#1046] concerns reminders and [#1049] migrations. Neither establishes exhaustive discovery.

## Pagination and gaps without a verified fix

Keep the 100-row page size with complete traversal in [selection](../../scripts/work-loop.sh#L420) and [approval history](../../scripts/work-loop.sh#L2153). The former checks nested label totals. A failed or truncated required read needs reacquisition. [Refinement fixtures](../../test/refine-issue-recipes.test.ts#L2833) include failure after a successful page. [Dependency discovery](../../skills/repo/merge-deps/SKILL.md#L59) reports a full 1,000-row list as incomplete and [release discovery](../../skills/repo/release/REFERENCE.md#L571) stops at saturation. Keep the completeness check until a full inventory is available.

### Two independent branch cutoffs

[prune-branches](../../skills/repo/prune-branches/SKILL.md#L39) first protects branches, then classifies each side. Its two GitHub lists answer different questions. A successful response of exactly 1,000 rows proves neither list complete. Neither command checks for another row.

- **Protection — trace.** The [open request list](../../skills/repo/prune-branches/REFERENCE.md#L191) contributes heads to the protection set. A sole open request at position 1,001 can leave an otherwise unprotected branch out of that set. An [unknown protection source](../../skills/repo/prune-branches/REFERENCE.md#L213) requires a report with no deletion offers. Silent truncation supplies no read error to trigger that safeguard.
- **Classification — replay.** The [all-state list](../../skills/repo/prune-branches/REFERENCE.md#L103) feeds the [merged-head check](../../skills/repo/prune-branches/REFERENCE.md#L121). If the matching request falls outside the prefix, the branch can lose its [default merged classification](../../skills/repo/prune-branches/SKILL.md#L52), even with complete protection data. The [recipe tests](../../test/prune-branches-recipes.test.ts) exercise supplied heads. They cannot detect a missing input row.

In a disposable repository, fork `topic` and `side` from `dev`, commit a different file on each, merge `side` into `topic` with `--no-ff`, then squash `topic` into `dev` and commit. The trees matched, but `topic` was not an ancestor of `dev` and `git rev-list --merges --count dev..topic` returned 1. The [landed recipe](../../skills/repo/prune-branches/REFERENCE.md#L152) therefore skipped **both** patch tests and emitted nothing. This preserves the check against losing merge resolutions.

Place the only same-repository merged request for `topic` into `dev` at either position below in 1,001 synthetic rows. Filter **after** taking the prefix. Pass the matching head and base to `merged-head`, leaving the head empty on a miss. Keep the branch tip fixed at the request head throughout.

| Matching row | First 1,000 rows                | Complete list       |
| :----------- | :------------------------------ | :------------------ |
| 1,000        | Merged at exact tip             | Merged at exact tip |
| 1,001        | No testimony, no patch fallback | Merged at exact tip |

The second row loses category 1. Other categories have separate criteria. No classification authorizes deletion. [#1050] retains both completeness gaps. Recheck each list independently through its last page, including failure after a full page, before treating a missing match as evidence.

### Outstanding checks on #1050

The [initial review](https://github.com/TitusKirch/skills/pull/1061#issuecomment-8242959256) identified missing coverage. [#1050] retains the following checks. [#1039] covers transport, [#1044] PR publication and [#1042] issue authorization. None assigns these specific repairs. Keep [#1050] open until each check has a verified result or a separate issue explicitly covering it.

- **Branch lists.** Repeat the two cases above with an open head and a merged head beyond their respective cutoffs. Verify report-only handling for unknown protection and exact-tip classification after complete history. Include a moved tip as a negative control.
- **Nested lists — trace.** [Implementation prerequisites](../../skills/work/implement-issue/REFERENCE.md#L1100) read 50 edges. [Issue relation readback](../../skills/work/issue/trackers/github.md#L34) explicitly requires exhausting pages. [Inbox filtering](../../skills/work/triage-inbox/trackers/github.md#L21) reads 100 labels per issue even when the outer cursor advances. Check provider cardinalities and place the only blocker at 51 or lifecycle label at 101 where possible. Verify that incomplete nested data cannot admit work and that a complete read excludes the blocked or already managed issue. Live cardinalities remain unverified.
- **Parent discovery — trace.** [The open PR query](../../skills/repo/pull-request/REFERENCE.md#L172) can miss the nearest ancestor at 101. [Reporting saturation](../../skills/repo/pull-request/REFERENCE.md#L191) exposes uncertainty. An explicit ordinary base bypasses discovery. Compare automatic selection with complete ancestry and the explicit-base path. A full prefix alone cannot establish that no parent exists.
- **Inbox cursor — replay.** Extract the [walk](../../skills/work/triage-inbox/REFERENCE.md#L257) between its `walk` markers. With no saved cursor and `take` succeeding, return issue 7 on every page of `walk_inbox github 10 preview`. Both newest → A → A → A → A and newest → A → B → A → B emitted 7 once and returned 1 only when the fifth read failed. A terminating second page with issue 8 returned 0 and emitted 7 and 8. Deduplicating items leaves the read loop running. Recheck both cycles without an injected failure, with a saved position and a valid wrap. Require termination, incomplete-inventory reporting, preserved resume state and no duplicate assessment on restart.
- **Local issue allocation — replay.** In an empty Git repository let a competitor create the next numbered `.claim` after each of 50 listings in the [committed tracker recipe](../../skills/work/issue/trackers/local.md#L50). The recipe exited 1 before listing for attempt 51. After contention stopped, a fresh invocation wrote the original draft once as `0051-audit.md`. All 50 claim checksums matched. Keep exclusive creation and interrupted drafts. The ceiling bounds repeated collisions, but the replay gives no reason for exactly 50. Recheck sustained contention, progress after the fiftieth collision and recovery without overwrite or duplication. Retry policy remains undecided.

## Catalog and installations

The lists below cover the entry points once per category. Where no separate stop emerged, output sizes, formats, protocol values and examples constrain the artifact or illustrate an input. They did not impose another work quota in this inspection.

- [Work](../../skills/work) (16). Admission, waits and interviews above cover `implement-issue`, `implement-issue-queue`, `review-issue`, `review-issue-queue`, `refine-issue`, `refine-issue-queue`, `issue`, `triage-inbox`, `decide`, `report-loop`, `supervise-repo` and `supervise-workspace`. No additional quota found in `catch-up`, `handoff`, `solve-problem` or `tldr`.
- [Repo](../../skills/repo) (27). The rows above cover `atomic-commit`, `pull-request`, `release`, `maintain-repo`, `merge-deps`, `update-deps`, `prune-branches`, `triage-security`, `optimize-ci`, `explore-behavior` and `model-check`. No additional work quota found in `address-review`, `create-formal-verification-skill`, `create-verification-skill`, `explain-why`, `maintain-formal-verification-skill`, `maintain-verification-skill`, `modernize-pr`, `optimize`, `prevent-regressions`, `prune-comments`, `review-external-pr`, `sync-manifest-links`, `sync-template`, `unslop`, `verify-behavior` or `write-devcontainer`. Preserve stage ordering where a read-only assessment gates later execution.
- [Docs](../../skills/docs) (11). Keep [paired design critique](../../skills/docs/design-brand/SKILL.md#L16) for independent proposals under explicit authorization and selection. [README highlights](../../skills/docs/compact-readme/SKILL.md#L44) and [instruction budgets](../../skills/docs/write-agent-instructions/SKILL.md#L78) trigger editing or justification. Demo sleeps pace recording. No further work quota found in `design-brand`, `compact-readme`, `write-agent-instructions`, `record-demo`, `build-brand`, `prune-adrs`, `prune-instructions`, `write-adr`, `write-contributing`, `write-docs` or `write-readme`.
- [Meta](../../skills/meta) (3). See `update-tituskirch-skills` above. No additional quota found in `report-skill-friction` or `validate-skills`. Keep [packaging bounds](../../skills/README.md#size) for install cost and conformance. Shrink the source or follow the documented maintainer approval path for budget changes.

[ADR-0062](../../docs/99.adr/0062-share-work-loop-helpers-through-the-core.md) separates shared dispatch from [standalone export](../../scripts/shared-work-helpers.ts#L83). On this pin `pnpm skills:check` passed. The paired replay compared the 57 entry files and **87 helper declarations** with canonical sources, accounting for removal of dispatch during export. No differences appeared in these comparisons. The [shared helper tests](../../test/shared-work-helpers.test.ts) additionally cover lock contention and binding loss. Only the implementation entry was exercised in both modes by the paired task replay. Byte comparisons cannot establish every host's behavior.

- [work-loop](../../scripts/work-loop.sh) (11) serves all six issue units and queues, `maintain-repo`, `merge-deps`, `report-loop`, `supervise-repo` and `triage-inbox`.
- [worklock](../../scripts/worklock.sh) (8) serves the same six, `supervise-repo` and `sync-manifest-links`.
- [verify-run](../../scripts/verify-run.sh) (20) serves `implement-issue`, `review-issue`, `solve-problem` and 17 repo skills — `address-review`, `create-verification-skill`, `maintain-formal-verification-skill`, `maintain-repo`, `maintain-verification-skill`, `merge-deps`, `modernize-pr`, `optimize-ci`, `optimize`, `prevent-regressions`, `prune-comments`, `review-external-pr`, `sync-manifest-links`, `unslop`, `update-deps`, `verify-behavior` and `write-devcontainer`.
- [resolve-config](../../scripts/resolve-config.sh) is shared by the union above (27). Another 21 bundle it directly — `compact-readme`, `design-brand`, `prune-adrs`, `write-adr`, `write-agent-instructions`, `write-contributing`, `write-docs`, `write-readme`, `report-skill-friction`, `update-tituskirch-skills`, `atomic-commit`, `explain-why`, `prune-branches`, `pull-request`, `release`, `sync-template`, `triage-security`, `decide`, `handoff`, `issue` and `tldr`.

## Paired replay

From the pinned checkout with locked dependencies, run the following in offline isolation. Both modes returned 12 charges and no pending items without a request limit, then 10 charges and exactly `local:11`, `local:12` pending with a request of ten. The tenth wake returned `outstanding` before settlement and `finished` after. The trace observes admissions. It never dispatches external workers.

<details>
<summary>Compare generated helpers and repeat the same one-slot backlog across restarts</summary>

```bash
pnpm skills:check
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { execFileSync as run } from 'node:child_process';
import { mkdtempDisposableSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { discoverSkills, paths } from './scripts/gen-skills.ts';
import { selectRuntime } from './scripts/shared-work-helpers.ts';
import { checkoutRuntime } from './test/helpers.ts';

using scratch = mkdtempDisposableSync(resolve(tmpdir(), 'audit-'));
const out = resolve(scratch.path, 'bundle');
run('pnpm', ['skills:sync', '--standalone', out]);
const catalog = discoverSkills(paths(process.cwd()));
assert.deepEqual(readdirSync(out).sort(), catalog.map(s => s.name).sort());
const read = file => readFileSync(file, 'utf8');
const counts = {};
for (const { name, path } of catalog) {
  const skill = resolve('skills', path);
  assert.equal(read(out + '/' + name + '/SKILL.md'), read(skill + '/SKILL.md'));
  for (const row of read(skill + '/dependencies.tsv').split('\n')) {
    const [kind, helper, , mode] = row.split('\t');
    if (kind !== 'core') continue;
    const file = helper + '.sh';
    const src = read('scripts/' + file);
    const shared = mode === 'shared';
    if (shared) assert.equal(read('cores/tituskirch-skills-core/' + file), src);
    assert.equal(read(skill + '/templates/' + file),
      shared ? read('scripts/shared-helper-entry.sh') : src);
    assert.equal(read(out + '/' + name + '/templates/' + file),
      shared ? selectRuntime(src, { dispatch: false }) : src);
    const key = mode + '/' + helper;
    counts[key] = (counts[key] ?? 0) + 1;
  }
}
console.log(catalog.length, counts);

const items = Array.from({ length: 12 }, (_, i) => 'local:' + (i + 1));
for (const skill of [resolve('skills/work/implement-issue'), out + '/implement-issue']) {
  const env = { ...process.env, ...checkoutRuntime(skill) };
  for (const request of [[], ['10']]) {
    using clone = mkdtempDisposableSync(resolve(scratch.path, 'clone-'));
    const cwd = clone.path;
    run('git', ['init', '-q', cwd]);
    const task = (verb, ...args) => JSON.parse(run('sh',
      [skill + '/templates/work-loop.sh', 'task', verb, 't', ...args], { cwd, env }));
    task('begin', ...request);
    const drain = (...args) => task('drain', 'implement', 'd', ...args).drain;
    drain(JSON.stringify(items));
    const started = [];
    for (const [i, item] of items.entries()) {
      const id = 'p' + (i + 1);
      const now = Math.floor(Date.now() / 1000);
      const signal = { available: 1, observedAt: now, expiresAt: now + 60 };
      const reservation = { workers: [id], reconciled: true, deadline: now + 60,
        needs: { cpu: 1, memory: 1, disk: 1, provider: 1 },
        telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal } };
      const wake = () => task('admit', id, 'implement', item, 'rev', 'd', '[]',
        JSON.stringify(reservation));
      const first = wake();
      if (request.length && i >= 10) {
        assert.equal(first.state, 'exhausted');
        assert.equal(first.limit, 'request');
        break;
      }
      assert.equal(first.state, 'admitted');
      started.push(first.admission.item);
      if (i === 9) {
        const resumed = task('continue');
        assert.equal(resumed.used, 10);
        assert.deepEqual(resumed.outstanding.map(r => r.id), ['p10']);
        assert.equal(wake().state, 'outstanding');
      }
      task('finish', id, 'complete', JSON.stringify([{ id, state: 'ended', proof: 'fixture' }]));
      if (i === 9) assert.equal(wake().state, 'finished');
    }
    const n = request.length ? 10 : 12;
    const saved = drain();
    assert.deepEqual(started, items.slice(0, n));
    assert.deepEqual(saved.attempts.map(r => r.item), started);
    assert.deepEqual(saved.remainingItems, items.slice(n));
    const state = task('continue');
    assert.equal(state.used, n);
    assert.deepEqual(state.outstanding, []);
    console.log(n, saved.remainingItems);
  }
}
JS
```

</details>

## Recheck before closing the audit

Run `pnpm skills:check`, the paired replay, the linked Node tests and `pnpm evals:check` offline at each affected landed revision. Record the new SHA, unchanged inputs, old and new results, remaining item and charge IDs and any skipped paths. On interruption retain partial evidence and rerun affected cases from the original ledger. Recheck installed consumers after regeneration, including any moved helpers. Roll back coupled source and generated changes together without erasing charges, pending work or existing grants.

The 2026-12-31 recheck still found `e296aefc` at the tip of `dev`. No later revision was available to credit. The [outstanding checks](#outstanding-checks-on-1050), required post-landing replays, actual host capabilities and model-driven outcomes remain **open under [#1050]**. This inventory provides the baseline for those checks.

## Recheck on 2027-01-01

On [dev at 5f051a4e](https://github.com/TitusKirch/skills/tree/5f051a4e4490567d06655568efd6fac1e43f4132), **the ordinary drain still stops at ten**. Independent maintenance checks can now overlap, and release observation can resume from events. The first recheck covered [all changes through 5f051a4e](https://github.com/TitusKirch/skills/compare/e296aefc...5f051a4e). [The next revision](#convention-samples-on-a5bea695) changed how both consumers reuse commit history.

### Admission, progress and recovery

- **Backlog replay.** In both installations the [same script](#paired-replay) admitted `local:1` through `local:12` in order with one slot. Restart at ten retained only `p10` outstanding. Repeated wakes returned `outstanding` and then `finished` without another charge. An explicit ten left exactly `local:11` and `local:12` pending. The [ordinary drain control](../../test/task-allowance.test.ts#L332) still gets `drainLimit` for 11. [Rolling admission](../../test/rolling-admission.test.ts#L451) reaches 25 in a bound scope and distinguishes authorized arrivals from finite selection. Keep the scope and charge checks. [#1037] still owns the [implicit ten](../../scripts/work-loop.sh#L2332) and the [two defaults of five](../../scripts/work-loop.sh#L3074) for [dependency submissions](../../scripts/work-loop.sh#L3185). With a local ceiling of eight, [the target default](../../test/task-allowance.test.ts#L665) still permits a sixth assessment but blocks its submission after restart.
- **Capacity replay.** [#1026] landed in `6faaddfc`. A waiting review keeps its turn after one competing start consumes needed capacity. A refusal holds the affected pool while independent work can proceed. [Cross-clone tests](../../test/task-allowance.test.ts#L1747) cover shared local resources (`d4121c56`) and [provider tests](../../test/task-allowance.test.ts#L2772) cover a designated quota owner (`90622275`). Two installations compete for one slot. Settlement frees the slot while spend survives until reset. Interrupted writes require reconciliation. A newer refusal invalidates an earlier probe's success. Keep these controls and [their recovery conditions](../../skills/work/implement-issue/COORDINATION.md#L70).
- **Two gaps remain.** With fresh unreported concurrency, [the owner replay](../../test/task-allowance.test.ts#L2962) admits two single starts and refuses a third. A ceiling of one blocks the second. Expired, failed and zero readings give distinct holds. Both [local](../../scripts/work-loop.sh#L2514) and [shared](../../scripts/work-loop.sh#L3028) paths still use two. This leaves [#1037] OQ-1 **b** open for matching provider/account overlap history, invalidation and probing on expiry. Shared resource accounting alone cannot establish workspace ownership. Keep sequential visits under OQ-2 **a** pending [#1048]. The [workspace suggestions](../../skills/work/supervise-workspace/REFERENCE.md#confirmation) remain unchanged.
- **Maintenance replay.** [#1041] landed in `6d093632`. With proven isolation and capacity the [planner](../../skills/repo/maintain-repo/REFERENCE.md#L330) permits independent reads and trials. [Tests](../../test/maintain-schedule.test.ts#L1636) overlap reads, order conflicting writes and preserve unrelated reads when a trial lacks isolation. Keep ordered integration, revalidation after drift and the stop on a red combined gate. Only `merge-deps` and `update-deps` may [try a second time](../../skills/repo/maintain-repo/REFERENCE.md#L456). Keep the human handoff after a second failure to protect shared changes. [The retry replay](../../test/task-allowance.test.ts#L1548) requires authority and changed evidence before reserving another check.
- **Release replay.** [#1043] landed in `665d332b`. [The observer](../../skills/repo/release/REFERENCE.md#observe-a-wait) subscribes before inspection. [Partial coverage and loss](../../test/release-recipes.test.ts#L972) retain inspections at most 20 seconds apart within the saved end. [Duplicate wakes after a lost reply](../../test/release-recipes.test.ts#L2634) trigger merge readback. Keep fresh reads, the earlier deadline and manual handoff when no wake is available. The 600-second default remains. Live subscriptions, [publication](../../skills/repo/release/REFERENCE.md#L173) and [review CI](../../skills/work/review-issue/templates/ci-state.jq#L8) still need separate proof.
- **Other traces.** [Evidence](../../skills/work/refine-issue/REFERENCE.md#L228) and [consensus](../../skills/work/refine-issue/COORDINATION.md#L9) still stop at three and two rounds respectively. [#1037] retains productive continuation and cycle detection. [#947] closed without a mixed-host generation count verified here. Keep exploration limits with [plan and attempt checks](../../skills/work/supervise-repo/templates/explore.py#L97) (`b2883fb6`). [#1049] bound migration confirmation to the selected store (`5f051a4e`). This does not establish that all legacy inputs can be retired.

### Six additional work skills

The [export comparison](#paired-replay) matched **63 entries and 97 helper declarations**. The baseline consumers remain. Five additions use the shared resolver (32 total). Four add worklock (12 total) and one adds verify-run (21 total). The 11 shared work-loop and 21 bundled resolver declarations are unchanged. [Shared and standalone tests](../../test/shared-work-helpers.test.ts) exercise separate triage and CI recovery lock ownership.

- [Captain](../../skills/work/captain/REFERENCE.md#watcher-turns) (`b11051e0`, `25373300`) adds no core row. [Recovery tests](../../test/captain.test.ts#L156) cover a duplicate completion during restart, a shared last slot and the joint quiet check after waiting. Keep one owner per selected queue until reconciliation. [#1014] still tracks coordination across supervisors.
- [Named triage](../../skills/work/triage-issue/SKILL.md#L15) (`3e19d384`) adds worklock. Keep one explicitly named issue per assessment. At this revision the inbox handled batch discovery. [The later triage queue](#triage-queue-on-48547b67) adds opt-in routing.
- [CI recovery](../../skills/work/recover-ci/SKILL.md#L50) (`132b8545`) adds verify-run. Its [queue](../../skills/work/recover-ci-queue/SKILL.md#L47) (`57357504`) adds worklock. Keep one draft per uncovered shared problem and one reservation per diagnosis. Count unresolved attempts against the diagnosis budget and hold their capacity until reconciled. These are scope and duplicate prevention rules.
- [Delivery](../../skills/work/deliver-issue/REFERENCE.md#L223) and [its queue](../../skills/work/deliver-issue-queue/REFERENCE.md#refill) (`1916fb3b`, `21bf3020`) both add worklock. One proposal per refill preserves the grant order. [Landing checks](../../test/work-loop-landing.test.ts) distinguish queued, refused and merged submissions. Keep pending reservations through restart and pause the affected target until push CI and any required recovery are verified.

### Convention samples on a5bea695

[#1045] landed in [dev at a5bea695](https://github.com/TitusKirch/skills/commit/a5bea695e948d9940405cd8bfcaa61278c50deec). **Age alone no longer forces a reread of commit subjects.** On `5f051a4e` the [commit](https://github.com/TitusKirch/skills/blob/5f051a4e4490567d06655568efd6fac1e43f4132/skills/repo/atomic-commit/REFERENCE.md#L58) and [PR](https://github.com/TitusKirch/skills/blob/5f051a4e4490567d06655568efd6fac1e43f4132/skills/repo/pull-request/REFERENCE.md#L100) recipes reused an unchanged sample at ages 0 and 259,199 seconds. At 259,200 and 259,201 seconds both dropped the history and kept the matching rule hint.

For the new [commit](../../skills/repo/atomic-commit/REFERENCE.md#L45) and [PR](../../skills/repo/pull-request/REFERENCE.md#L93) recipes, repeat the [two-commit replay](../../test/atomic-commit-recipes.test.ts#L87) with a fixed commitlint file. Set the writer’s clock to a fixed second, advance the reader’s clock by each age above and swap consumers. In both directions all four reads returned one scoped subject out of two, one `feat` and one `fix`. Both recipes rechecked commit IDs. Git tracing showed no second `git log`. Explicit `--refresh` reread both subjects. Adding a third commit forced a fresh count of three.

Keep the 80-subject scope and 200-subject vocabulary windows. [Changed history](../../test/atomic-commit-recipes.test.ts#L144), [sampling inputs](../../test/atomic-commit-recipes.test.ts#L205) or [incomplete evidence](../../test/atomic-commit-recipes.test.ts#L248) prevent reuse. A [changed preset](../../test/atomic-commit-recipes.test.ts#L342) can still forbid a title when both the rule hint and history match. Recheck effective rules and templates before writing. The counts are advisory. This change leaves the issue catalog refresh untouched and provides no mixed-host count for [#947].

On this revision both exported recipes matched their sources. The [paired replay](#paired-replay) again matched 63 entries and 97 helper declarations, charged 1–12 once and left only 11–12 pending with an explicit ten. Repeating the synthetic checks below gave the same results.

### Triage queue on 48547b67

[Dev at 48547b67](https://github.com/TitusKirch/skills/commit/48547b67c996621c39aebf271789287db45649be) adds an opt-in queue for routing reports. **An ordinary triage drain stops at ten even when the worker is free.** [Step 3](https://github.com/TitusKirch/skills/blob/48547b67c996621c39aebf271789287db45649be/skills/work/triage-issue-queue/SKILL.md#L21) applies the cutoff after ordering eligible reports. The [helper](https://github.com/TitusKirch/skills/blob/48547b67c996621c39aebf271789287db45649be/scripts/work-loop.sh#L2341) reports the same limit and [enforces it](https://github.com/TitusKirch/skills/blob/48547b67c996621c39aebf271789287db45649be/scripts/work-loop.sh#L2868) when the drain has no bound list. A new drain can continue. The [proposal for #1037](https://github.com/TitusKirch/skills/pull/1080) had not landed at this revision. The [post-landing replay](#scheduling-on-2e1a0ff1) covers both the helper and step 3. A change to the helper alone would still leave the caller selecting ten.

To repeat the [paired replay](#paired-replay), commit `{"work":{"triage":{"enabled":true}}}` in each disposable clone before `task begin`. Use stage `triage` for both `drain` and `admit`. For the ordinary case omit both `drain` calls and stop on `drainLimit` at item 11. For the other cases [bind all twelve items](../../scripts/work-loop.sh#L2805) and vary one limit at a time. Set `work.cap` or `taskAllowance` in the same committed config when testing those controls. Both installations returned the same results after restart at ten.

| Input                                 | Eleventh admission             | Charged once | Remaining in the bound list |
| :------------------------------------ | :----------------------------- | :----------- | :-------------------------- |
| Ordinary drain                        | `drainLimit`                   | 1–10         | No bound list               |
| Selected list                         | `admitted`                     | 1–12         | None                        |
| Selected list, request of ten         | `exhausted` by `request`       | 1–10         | 11 and 12                   |
| Selected list, `work.cap` of ten      | `exhausted` by `work.cap`      | 1–10         | 11 and 12                   |
| Selected list, `taskAllowance` of ten | `exhausted` by `taskAllowance` | 1–10         | 11 and 12                   |

The [queue](../../skills/work/triage-issue-queue/SKILL.md#L22) handles one assessment at a time. Recheck this ordering separately for independent reports with spare capacity. The one-slot replay cannot establish whether they can overlap. Keep [one owner per issue](../../scripts/worklock.sh#L122) and [one effect at a time](../../skills/work/triage-issue-queue/SKILL.md#L24). A [competing refinement](../../test/task-allowance.test.ts#L121) sees the outstanding assessment until settlement. After a lost reply, [reconcile the specific write](../../test/triage-issue-queue.test.ts#L150) before proceeding. [Recovery](../../test/triage-issue-recovery.test.ts#L8) retries only the owned change after proof of absence and renewed permission. [Refinement](../../skills/work/refine-issue-queue/SKILL.md#L141) requires verified evidence and [consumes it once](../../test/triage-issue-queue.test.ts#L14).

The export matched **64 entries and 97 helper declarations**. [The new queue](../../skills/work/triage-issue-queue/dependencies.tsv) calls `triage-issue` and `implement-issue` without adding a direct core dependency. Its [intake helper](../../skills/work/triage-issue-queue/templates/intake.py) matched byte for byte. The implementation replay and [sample reuse in both directions](#convention-samples-on-a5bea695) gave the same results as on `a5bea695`. The seven checks below remain open.

### Worker isolation on 96a64cd9

**One writer per worktree still allows independent work to overlap.** On [48547b67](https://github.com/TitusKirch/skills/blob/48547b67c996621c39aebf271789287db45649be/scripts/worker-guard.py#L486) the guard requested a shared checkout. On [96a64cd9](https://github.com/TitusKirch/skills/commit/96a64cd99b629b55a4df685dfb810632525d0974) the [guard](../../scripts/worker-guard.py#L536) requests a fresh worktree for each issue admitted by the [implementation queue](../../skills/work/implement-issue-queue/SKILL.md#L85). [Launch instructions](../../skills/work/implement-issue/COORDINATION.md#L196) still serialize dispatch through receipt recording. That ties each reply to its request before the next dispatch. The [overlapping shells](../../test/worker-continuation.test.ts#L114) ran concurrently in distinct trees.

- **Ownership.** In both installations the [T3 fixture](../../test/fixtures/t3.ts#L222) started two simulated writers with a draft in the coordinating clone. Each wrote its own assignment ID to the same relative path. The draft and launch tree stayed intact. Redirecting one child to the other tree blocked entry. Restoring its original path allowed entry until settlement. In [both arrival orders](../../test/worker-continuation.test.ts#L46), a delayed writer and a continuation could not share one tree. [Maintenance](../../skills/repo/maintain-repo/REFERENCE.md#L381) instead binds the pass or trial at its own commit. The [pass and trial replay](../../test/worker-checkout.test.ts#L62) refused a second writer in the same tree. Advancing its commit then blocked the first writer’s next entry. Keep exclusive ownership through settlement and [preserve uncertain trees](../../skills/work/implement-issue/REFERENCE.md#cleaning-up-worktrees).
- **Lost acknowledgement.** With an allowance of one, [the receipt was recorded before the reply was lost](../../test/task-allowance.test.ts#L124). Restart found the same writer with or without a watcher. A replacement returned `outstanding`. A pending build kept the result at `working`. Delivering the completed result twice left one charge and one `awaitingReview` outcome.
- **Missing receipt.** Keep the [one-second checks and 240-second default](../../scripts/worker-guard.py#L605) to bound the child's wait. With the wait set to zero, [giving up](../../test/worker-nonstart.test.ts#L24) proved a start. A late receipt allowed [exit reconciliation](../../test/worker-recovery.test.ts#L7) without reopening entry. With no receipt, [settlement](../../scripts/worker-guard.py#L746) required revocation, reconciliation and matching proof of `neverInvoked` or `refusedBeforeStart`. A timeout failed that check. Contradictory evidence restored the hold. Keep [one successor per phase](../../test/worker-phases.test.ts#L208) to prevent duplicate work. A proven non-start allowed a replacement. An accepted successor could continue in its own next phase.

The [review guard](../../skills/work/review-issue/SKILL.md#L138) accepted the [pinned SHA](../../test/worker-checkout.test.ts#L218) and refused the newer tip after the branch advanced. Without a reviewed head, only `blocked` or `escalated` passed. Keep this check so acceptance applies only to the revision examined.

### Approval recovery on 255a3249

[255a3249](https://github.com/TitusKirch/skills/commit/255a32497317de83aedae1a572d8705c691c8f4d) changed only the recovery tests. In the [unchanged control](../../test/work-loop-recipes.test.ts#L3192), reclaim recovered the original approval. When an outsider edited the brief before claim and a maintainer edited it afterward, [both tracker readers](../../test/work-loop-recipes.test.ts#L3045) still reported both editors in order. GitHub returned the approved text and GitLab the approval time. Keep the [check before restoring approval](../../skills/work/implement-issue/COORDINATION.md#L27). The [rule](../../skills/work/implement-issue/REFERENCE.md#setting-approved-back) requires authority for every intervening change before restoration. These fixtures exercise revision reads. They make no live label changes.

On both revisions the [paired replay](#paired-replay) matched **64 entries and 97 helper declarations**. Both installed guards matched [the source](../../scripts/worker-guard.py). Each installation charged `local:1` through `local:12` once for a selected list. At restart only `p10` was outstanding. Its repeated wake returned `finished` after settlement. An explicit ten left exactly `local:11` and `local:12` pending. The [five triage cases](#triage-queue-on-48547b67) also repeated, including the ordinary refusal at 11. Neither landing changed [admission](../../scripts/work-loop.sh#L2868) or resolved the remaining [#1037] questions about capacity.

### Scheduling on 2e1a0ff1

[The change for #1037](https://github.com/TitusKirch/skills/pull/1080) landed on [dev at 2e1a0ff1](https://github.com/TitusKirch/skills/commit/2e1a0ff1c1726856113becd342b8a9d9b4ad563e). **An ordinary drain now reaches item 12 on one slot.** An explicit ten still leaves 11 and 12 pending. The [implementation](../../skills/work/implement-issue-queue/SKILL.md#L77), [review](../../skills/work/review-issue-queue/SKILL.md#L81), [refinement](../../skills/work/refine-issue-queue/SKILL.md#L242) and [triage](../../skills/work/triage-issue-queue/SKILL.md#L21) queues apply explicit limits. The [ledger](../../scripts/work-loop.sh#L2875) also checks the remaining task and stage balances.

Repeat the [one-slot replay](#paired-replay) for both `implement` and `triage` with the [five inputs above](#triage-queue-on-48547b67). Omit both `drain` calls for ordinary intake. Reuse task `t`, drain `d`, revision `rev` and the twelve item IDs after restart. On each revision, the export matched **64 entries and 97 helper declarations**. Both installations gave the same results.

| Input                                                                               | [255a3249](https://github.com/TitusKirch/skills/blob/255a32497317de83aedae1a572d8705c691c8f4d/scripts/work-loop.sh#L2868) | 2e1a0ff1          |
| :---------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ | :---------------- |
| Ordinary                                                                            | `drainLimit` at 11                                                                                                        | Charged 1–12 once |
| Selected list                                                                       | Charged 1–12 once                                                                                                         | Charged 1–12 once |
| Selected list with request, `work.cap` or `taskAllowance` of ten, tested separately | Charged 1–10 once                                                                                                         | Charged 1–10 once |

Restart found only `p10` outstanding. Its wake returned `outstanding` before settlement and `finished` afterward. In an ordinary drain on `2e1a0ff1`, a fresh attempt ID for the same item and revision returned `attempted` with ten charges. Each capped list retained exactly `local:11` and `local:12`.

In the [standalone and supervised tests](../../test/task-allowance.test.ts#L1157), continuous intake added eligible arrival 13. Finite selection rejected it. Both withheld 14 because its labels conflicted. Keep those scope and eligibility checks. A live owner blocked review until [handoff](../../test/supervise-repo-recipes.test.ts#L322). One assessment at a time remains a [triage instruction](../../skills/work/triage-issue-queue/SKILL.md#L22). Spare capacity alone cannot establish safe overlap.

**Dependency submissions.** Repeat the [six-assessment replay](#admission-and-recovery) with the local and target [caps](../../tituskirch-skills.schema.json#L686) independently omitted or set to six. Resume the same task before assessment six. Previously [task creation](https://github.com/TitusKirch/skills/blob/255a32497317de83aedae1a572d8705c691c8f4d/scripts/work-loop.sh#L3083) and [target lookup](https://github.com/TitusKirch/skills/blob/255a32497317de83aedae1a572d8705c691c8f4d/scripts/work-loop.sh#L3194) each substituted five. Now all four combinations permit six simulated submissions. An explicit five on either side still permits assessment six but blocks its submission after restart. A duplicate reservation returned `pending`. Queued then merged counted once. Keep the [tightest confirmed ceiling](../../scripts/work-loop.sh#L3204) and reconcile uncertain submissions before retry.

**Capacity.** [The queue rule](../../skills/work/implement-issue/COORDINATION.md#L62) implements OQ-1 **b** for implementation and review. For both queues, repeat the [preview](../../test/rolling-admission.test.ts#L141) with zero through three active workers, eight free units per local resource, one unit needed per worker and fresh provider data without a slot count. [The previous fallback](https://github.com/TitusKirch/skills/blob/255a32497317de83aedae1a572d8705c691c8f4d/scripts/work-loop.sh#L2524) allowed two slots with or without overlap history. [Local admission](../../scripts/work-loop.sh#L2471) and the [shared owner](../../scripts/work-loop.sh#L3050) allow one trial above fresh successful overlap for the same provider, account, scope and unit.

With [evidence of two concurrent successes](../../test/task-allowance.test.ts#L1095), starts two and three passed and four waited. With no history, expired history, a provider mismatch or pressure, only one probe from idle passed. Account drift also blocked the second start. Missing, stale or failed current readings and a reported zero blocked even the first. [Across clones](../../test/task-allowance.test.ts#L3412) a second start waited until matching evidence arrived. Keep [holds for missing metrics](../../test/rolling-admission.test.ts#L183), host headroom and explicit limits. [Refusal](../../test/task-allowance.test.ts#L1520) survived restart and required a successful current probe. These fixtures supply the measurements. Live telemetry remains unverified.

**Progress and waiting.**

- [Refinement](../../skills/work/refine-issue/templates/progress.jq) compares confirmed sets of unresolved IDs. [Five evidence rounds, four crosses and three draft checks](../../test/refine-issue-recipes.test.ts#L39) could continue while the set strictly shrank. Repetition, a returning issue or missing confirmation stopped the phase. An empty confirmed set completed it. Keep independent checks and effort limits.
- [Review CI](../../skills/work/review-issue/templates/ci-state.jq#L8) stayed pending at 601 seconds with no deadline. The old reducer reported zero time left. At the same timestamp, green resolved the wait on the original head. A moved head required revalidation and a saved 600-second timeout still expired. The [GitHub](../../test/work-loop-recipes.test.ts#L1148) and [GitLab](../../test/work-loop-recipes.test.ts#L1600) readers reported the anchor without an implicit end.
- [Release observation](../../skills/repo/release/REFERENCE.md#L54) retains a default of 600 seconds per wait. With 60 seconds requested but only ten left, [merge readback](../../test/release-recipes.test.ts#L2751) read once and stopped unconfirmed at the saved end. Keep the original end and reconcile before any further effect.
- [Workspace confirmation](../../skills/work/supervise-workspace/REFERENCE.md#L32) accepts explicit `null` for absent limits. [Visit preflight](../../test/supervise-repo-recipes.test.ts#L1536) allowed another start after 11 starts and 14,401 seconds, then refused with a repository allowance of three. [Yield and resume](../../test/workspace-ceiling.test.ts#L11) preserved one task and its charge. Narrowing to ten starts and 14,400 seconds persisted. Keep sequential visits under OQ-2 **a** and [ADR-0068](../../docs/99.adr/0068-confirm-one-sequential-workspace-run.md) pending [#1048].
- [Inbox discovery](../../test/triage-inbox-recipes.test.ts#L940) resumed with `null` after taking 6 and returned 5 through 1 once. Both cursor cycles below still required an external timeout with either ten or `null`. Removing a quota leaves the cycle check open.

The exported progress and CI reducers, visit and workspace scripts, worker guard and triage intake helper matched their sources byte for byte. Both installations passed the [writer isolation replay](#worker-isolation-on-96a64cd9). The [convention cache controls](#convention-samples-on-a5bea695) passed in both directions. The [seven checks](#still-open-on-1050) remain open.

### Issue writes on 28058f60

[Dev at 28058f60](https://github.com/TitusKirch/skills/commit/28058f608abf3856da918bb7420be9422e47d3b0) removed a second confirmation for ordinary issue writes. **Trace.** [Previously](https://github.com/TitusKirch/skills/blob/2e1a0ff1c1726856113becd342b8a9d9b4ad563e/skills/work/issue/SKILL.md#L72), even an explicit rename waited after preview. [Step 7](../../skills/work/issue/SKILL.md#L69) now permits the requested fields or links after preview and revalidation. A new duplicate or changed target holds the affected write until resolved. On [restart](../../skills/work/issue/REFERENCE.md#reconciling-partial-writes), verify earlier writes before retrying missing ones. Keep preview-only and unattended stops, and separate confirmation for [automation, holds and private adoption](../../skills/work/issue/SKILL.md#L86).

**Offline replay.** With no reply after preview, the [plain create fixture](../../test/eval-fixtures.test.ts#L15204) accepted one create followed by a read of title, body and labels. It rejected a second prompt, no create, an ID-only read and a duplicate create. For [requested pickup](../../test/eval-fixtures.test.ts#L15281), explaining the trigger and waiting passed. Applying it immediately failed. The [earlier grader](https://github.com/TitusKirch/skills/blob/2e1a0ff1c1726856113becd342b8a9d9b4ad563e/test/eval-fixtures.test.ts#L15232) accepted that immediate trigger. These are scripted actions against fixture trackers. They establish what the graders detect.

**Allocation replay.** Repeat the [local race](#outstanding-checks-on-1050) in each installation. Keep one collision count across invocations, stop competing after the chosen count and restart only on failure. With 49 collisions, the first invocation wrote `0050-audit.md`. With 50 collisions, the first exited 1 without a draft in the store and the second wrote `0051-audit.md`. With 100 collisions, two invocations exited 1 and the third wrote `0101-audit.md`. Each store held one exact copy of the input and every competing claim unchanged. The [50-try cutoff](../../skills/work/issue/trackers/local.md#L53) still interrupts progress even when the next number is free.

**Scheduling after the landing.** Repeating the [five-input comparison](#scheduling-on-2e1a0ff1) against `255a3249` and `28058f60` reproduced the change from ten to twelve ordinary starts for implementation and triage. Shared and standalone installations agreed across 64 entries and 97 helper declarations. On the new revision each explicit ten left only items 11 and 12 pending. Restart at ten found only `p10` outstanding. Repeated wakes before and after settlement added no charges. Fresh evidence of two concurrent successes permitted a third start. Expired overlap allowed one probe from idle. Missing current readings blocked both queues.

### Still open on #1050

These are the [outstanding checks](https://github.com/TitusKirch/skills/issues/1050#issuecomment-8243266519) after the offline recheck. Synthetic rows test the effect of truncation. They cannot establish live service limits.

1. **Open heads.** The [1,000-row prefix](../../skills/repo/prune-branches/REFERENCE.md#L181) omitted the only open `topic` at 1,001 in a synthetic list. Verify exhaustive protection and report-only behavior on a failed read after a full page.
2. **Merged history.** Repeating the [squashed topic replay](#two-independent-branch-cutoffs) gave exact-tip evidence at 1,000, no testimony at 1,001 until the full list was supplied, and `moved` after advancing the tip. Neither patch fallback fired. The [independent all-state query](../../skills/repo/prune-branches/REFERENCE.md#L93) still needs complete history.
3. **Nested reads.** With an otherwise eligible issue 7 the [inbox filter](../../skills/work/triage-inbox/trackers/github.md#L21) included it with 100 ordinary label rows and excluded it with `ai: approved` appended at 101. Check supported cardinalities, [blocker 51](../../skills/work/implement-issue/REFERENCE.md#L1142) and rejection of incomplete reads before admission.
4. **Parent discovery.** In a linear history with a distant parent at row 1 and the nearest at 101, [the first 100](../../skills/repo/pull-request/REFERENCE.md#L216) exposed only the distant ancestor. With all rows, both qualified and the nearer tip contained the distant one. Verify [automatic selection with complete input and the explicit ordinary-base bypass](../../skills/repo/pull-request/REFERENCE.md#L236).
5. **Inbox continuation.** Starting at saved cursor A, [the walk](../../skills/work/triage-inbox/REFERENCE.md#L231) emitted 7 once for both A → A and A → B → A. Each kept reading until an external two-second timeout. The saved cursor remained A. A valid capped walk resumed at A, skipped covered 7, emitted 8, wrapped to 9 and cleared the cursor. Require the cyclic cases to terminate on their own, report incomplete discovery and resume without duplicate assessment.
6. **Local allocation.** The [49, 50 and 100 collision cases](#issue-writes-on-28058f60) preserved all claims but required a restart after every 50 collisions. The retry policy and progress within one invocation remain open.
7. **Further landings.** Repeat the paired and installed-consumer checks, pressure, progress and recovery cases at each relevant change. The combined replay does not isolate every intermediate revision or exercise live hosts. Withhold the final audit conclusion.

[#947]: https://github.com/TitusKirch/skills/issues/947
[#1014]: https://github.com/TitusKirch/skills/issues/1014
[#1022]: https://github.com/TitusKirch/skills/issues/1022
[#1023]: https://github.com/TitusKirch/skills/issues/1023
[#1026]: https://github.com/TitusKirch/skills/issues/1026
[#1031]: https://github.com/TitusKirch/skills/issues/1031
[#1032]: https://github.com/TitusKirch/skills/issues/1032
[#1033]: https://github.com/TitusKirch/skills/issues/1033
[#1037]: https://github.com/TitusKirch/skills/issues/1037
[#1038]: https://github.com/TitusKirch/skills/issues/1038
[#1039]: https://github.com/TitusKirch/skills/issues/1039
[#1041]: https://github.com/TitusKirch/skills/issues/1041
[#1042]: https://github.com/TitusKirch/skills/issues/1042
[#1043]: https://github.com/TitusKirch/skills/issues/1043
[#1044]: https://github.com/TitusKirch/skills/issues/1044
[#1045]: https://github.com/TitusKirch/skills/issues/1045
[#1046]: https://github.com/TitusKirch/skills/issues/1046
[#1048]: https://github.com/TitusKirch/skills/issues/1048
[#1049]: https://github.com/TitusKirch/skills/issues/1049
[#1050]: https://github.com/TitusKirch/skills/issues/1050
