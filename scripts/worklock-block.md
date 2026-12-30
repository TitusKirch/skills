Canonical spec for the work loops' single-flight lock. `scripts/gen-skills.ts` writes the
first part inside each unit's `<skills-worklock>` element in `REFERENCE.md` and the second
inside `<skills-worklock-coordination>` in `COORDINATION.md`; `pnpm skills:check` fails if a
copy drifts. Edit it here, never in a skill.

The first part holds what every run needs, also where it meets a held or orphaned lock. The
second holds what only drains, supervised work and recovery need.

Everything below is self-contained: a skill can be installed alone, so it must not link
to another skill or to a file at the repo root.

It is mirrored into the three **units** that take a lock (`implement-issue`, `review-issue`,
`refine-issue`), not into the three queues. A queue cannot run without its worker, so it
**names** the worker's documents for this spec and keeps it out of its `SKILL.md`.

How a lock is made, stamped, judged and released is `scripts/worklock.sh` and is held by
`test/worklock.test.ts`. This text says which lock a run takes, when, and what its
answer means.

<!-- worklock:body -->

## The single-flight lock

Run drains, units and reconcile in one clone across linked trees. See [Coordination](COORDINATION.md#coordinating-the-locks) for queues, parallel work, recovery, remote machines and migrations. Under `$(git rev-parse --git-common-dir)/tituskirch-skills/work/` use `<loop>.lock` and `<loop>/<ref>.lock`. Only `tree` uses checkout Git metadata. Use tracker number, Linear key or local file ID ([private naming](#local-store-locks)).

Use only [worklock](templates/worklock.sh) in the repo with `$skill` set to this skill directory. Workers reuse their assigned ID.

```sh
lock="$skill/templates/worklock.sh"
run=$(sh "$lock" id) # once per direct run
sh "$lock" acquire implement:42 "$run"   # 0 acquired · 10 held · 11 orphaned
sh "$lock" heartbeat implement:42 "$run" # 0 refreshed · 12 lost
sh "$lock" release implement:42 "$run" # 0 released · 12 lost
sh "$lock" judge implement:42 # 0 free · 10 held · 11 orphaned
```

On failure branch by status. `2` means call failure. On ownership loss (`12`) stop and report before tracker writes. Held and orphan reports include path, host, run, issue, refreshed time, age and window.

Acquire in order, explicitly release in reverse on every exit. Command traps release too soon. Heartbeat issue and tree together each step.

1. `tree` for implementers before issue and edits through handoff.
2. `implement:<ref>`, `review:<ref>` or `refine:<ref>` before lease through handoff, block, verdict or record, even direct or without a lease. Review covers its isolated gate tree.
3. Reread under lock, then lease if enabled. Server leases lack compare-and-swap. Local leases cannot protect across clones. Neither local store leases reviews.
4. [Shared gate](#the-shared-branch-gate-lock) per gate or push.
5. [Store](#local-store-locks) per local transition.

### A held or orphaned lock

Wait only for gate, push or `store` (retry store about a minute then stop and report).

- Held issue → no writes. If named stop and report holder, else skip.
- Held tree → stop before tracker writes and report holder’s issue. Only direct attended implementation may offer a separate worktree. Explain full install cost. On yes use `git worktree add` at `<absolute git-common-dir>/tituskirch-skills/work/implement-<ref>` with the issue branch strategy. Lock tree then issue before install or edits. After confirmed handoff follow **Cleaning up worktrees** from original checkout under both locks.

The 14400-second window must cover the longest step. Malformed stamps stay live. Beyond the window alone report **probably orphaned** with host, run, issue, age, path and printed removal command. Treat as held except gate/push pacing. A finished turn can resume and competing removers can both enter. Unattended stop. Attended offer removal. Only on explicit yes run the printed command and reacquire. Another run may win.

### Lease assignee

Units and reconcile preserve assignees except proven lease additions.

1. Before claim read assignees. Add missing runner only if preserving others. Confirm label and assignment. Keep both lists and claim write proof.
2. Ending `implementing` or `reviewing` for any reason, reread claim, assignments and full history under issue lock (also local `store`). Remove only that lease’s surviving addition. Preserve re-adds, leftovers and uncertain cases. Report uncertainty. Login, actor, age and lifecycle alone prove nothing.
3. Where supported write and verify lifecycle and assignees together. On failure report `error` and last confirmed state. Never reverse or retry assignment alone.

<a id="a-worker-seen-to-end"></a>**Bind the claim under the issue lock.** Confirm by write event ID or complete before/after history showing only expected transitions by the writer. For a multi-event swap join claim ID and final lifecycle event ID with `:`. Use the issue commit in-tree and [the journal](#local-store-locks) for private issues. Missing or ambiguous history proves nothing.

Stamp `heartbeat <loop>:<ref> <worker run> <ref> <proof>`. Later heartbeats retain `claim=`. Implement and review workers include a confirmed start event ID as optional `usageEvent` in the [unit result](#unit-result).

### The shared-branch gate lock

For all `branch:<name>` runs, gates may overlap gates and pushes may overlap pushes. Waiting pushes precede new gates. Skip for `worktree`. Release on every exit.

- Review holds `gate:<name>` from before fetching the gate tip through verdict transition or private readback. On `10` a push waits or lands and review holds no gate.
- Implementer or supervisor takes `push:<name>` after rebase onto fetched tip and checks. On `10` a gate runs. Keep unpublished work under `implementing` while the wait excludes new gates. Release after landing or rejection. On tip drift rebase, check and reacquire.

Each wait lasts up to about nine minutes.

```sh
sh "$skill/templates/worklock.sh" wait push:dev "$run" 42   # 0 this run's turn · 10 still held
```

Heartbeat all other locks before **every** call including the first. `12` stops the run before waiting or pushing. On `10` with positive `left=` repeat with the printed `began=` value as one more argument.

- After one stale window a push gets `0` with `overtaking`. Push and report named gates. Overtaken reviews rerun their gates.
- Never force a gate past a push. At `10` with `left=0` give no verdict, leave or return the issue to `awaitingReview` and report the push.
- Orphaned records alone do not block (`0`). Report them and the printed removal commands. Only a human removes them.

Recheck the tip before verdict. Pacing cannot exclude humans, other clones or overtaking pushes.

### Local store locks

**In-tree** protect index and tip. Assert branch, reread state, write and commit only the issue file, then release.

**Private issues** use decimal numbers only in issue slots, stamps and tree suffixes. Disclose coordination metadata and approved trees, never private paths, slugs, titles or text. Match binding, number, run, claim, transition and hashes before binding the completed journal sequence.

Follow **Private project store** in `update-tituskirch-skills` for confirmed `resolve.issues`. Hold unresolved storage. Take `store` last per mutation including allocation, holds, reviews and linkage. Use station run for claim and store. Verify separate `treeRun` if present. Under lock recheck owners, binding, authority, expected hash, state and hold. Use verified transition tool through atomic replacement, readback, journal completion and operational checkpoint. Release on every exit. Keep long work and publication outside. Never use private Git or tracker commits. On interruption preserve work and pending proposals including drafts. Use setup’s locked recovery, reread and hold outside edits or missing history. Never replay.

## Repeated inputs

At refinement intake and publication, implementation handoff and review requirements and verdict,
compare before display. Always fetch authorized inputs, permissions and required history in full.
Recompute decisions from fresh evidence. Immediately before writes recheck authority, revision and
scope independently. On failure discard partial output, reacquire or hold and report. Never reuse
withdrawn content.

Pipe private JSON to this recipe outside the model. Supply fresh `access` (boolean), `scope`
[run, worker, qualified source ID, object or path, authority, base, merge base, head] as nonempty
strings (use "-" only where inapplicable), verified page count `total` and ordered `pages`
[[source page number starting at 1, [[stable ID, exact text], …]], …]. Verify source, end cursor,
lengths and digests before comparison. Include authors and revisions in text.

Only after confirming the entire original remains directly inspectable, add `previous` with its
scope, original items, `visible:true`, actual full tool output `delivered` captured after truncation
and `cost` (extra prompt and check bytes). Never reconstruct delivery from source. On compaction,
summary, missing capture or doubt omit previous. A claim or receipt alone proves nothing.
One-field rows reference that original by ID. Replace the view in output order, dropping absent IDs.
Use direct reads if cheaper or Python unavailable.

```sh
# deliver-inputs:begin
python3 -I -c '
import json,sys
def wire(items,removed):
    return json.dumps(dict(items=items,removed=removed),ensure_ascii=False,separators=(",",":"))+"\n"
def valid(rows):
    return (type(rows)==list and all(type(r)==list and len(r)==2 and
            type(r[0])==str and r[0] and type(r[1])==str for r in rows)
            and len(dict(rows))==len(rows))
x=json.load(sys.stdin)
scope,pages=x["scope"],x["pages"]
if not (x["access"] is True and type(scope)==list and len(scope)==8 and
        all(type(s)==str and s.strip() for s in scope) and type(pages)==list and
        pages and type(x["total"])==int and len(pages)==x["total"]):
    sys.exit(1)
items=[]
for i,(number,page) in enumerate(pages,1):
    if type(number)!=int or number!=i or type(page)!=list:
        sys.exit(1)
    items.extend(page)
if not valid(items):
    sys.exit(1)
out=wire(items,[])
p=x.get("previous")
if (type(p)==dict and p.get("scope")==scope and p.get("visible") is True
    and type(p.get("cost"))==int and p["cost"]>=0 and valid(p.get("items"))
    and p.get("delivered")==wire(p["items"],[])):
    old,new=dict(p["items"]),dict(items)
    delta=wire([[k] if old.get(k)==v else [k,v] for k,v in items],
               [k for k in old if k not in new])
    if len(delta.encode())+p["cost"]<len(out.encode()):
        out=delta
sys.stdout.write(out)
'
# deliver-inputs:end
```

<!-- worklock:coordination -->

## Coordinating the locks

These rules extend [the single-flight lock](REFERENCE.md#the-single-flight-lock).

Queues lock `implement`, `review` or `refine` first through batch report including reconcile. If held report and exit. Direct units run independently. Mint worker IDs. Heartbeat per issue. When holding `tree` stamp `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`.

Sequential implement drains retain `tree` across workers. Parallel workers lock separate trees. Contributors lock only theirs while owners retain issue locks. Supervisors lock during upkeep. Held tree stops drains before lease. Skip locked issues and, in work loops, refinement states.

Reconcile under issue lock. Reread state and artifact, write and release. Live locks exclude recovery regardless of age or assignment. Report orphaned locks unchanged with issues untouched. Unattended skip those issues and stop on orphaned tree or drain. Absence proves only local inactivity. Keep age and assignee guards. Removal needs original assignment write proof or complete history linking it to claim.

### Early recovery

Off by default even on failure, cancellation or completion. Report thread and state for human intervention. Only where a repository decision proves client exit, the launching drain alone may recover once per issue. Require in order revoked assignment, completed `task_cancel`, no active run, children or background tasks and rejected `accept`.

1. Reap only matching host and worker issue lock. Stop on foreign (12), leaving replacement, or error (2), including failed owner read leaving lock intact.

```sh
sh "$skill/templates/worklock.sh" reap implement:42 "$worker" # 0 reaped or free
```

2. Reconcile under lock. Reread issue, claim history and artifact. Waive age and assignee guards only for matching current reaped `claim=`, unreplaced during worker lifetime with no later transition. Only proven original runs resume or release private claims. Otherwise hold for operator reconciliation.

On required read, write or verification failure stop that issue without retry this run. Preserve unpublished work. Report evidence, reaped owners and confirmed state per issue, plus failed step, lock disposition and unknown current state on failed readback.

### Other machines

No independent clones even locally. Coordinator locks issue and leases first, heartbeats through handoff then releases. Remote workers never lock, lease or reconcile. Stop writes on orphan or release. Private workers verify identical binding and operational state too.

### Changing versions or labels

Finish all older drains and direct runs before migration. Lock paths and stale handling can differ. Preview mappings in setup and confirm migrations before retiring names. Missing labels can look empty. Enable `reviewing` only once all drains recognize it to avoid competing verdicts and missed orphans.
