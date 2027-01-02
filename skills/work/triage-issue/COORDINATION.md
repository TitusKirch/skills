# triage-issue

<!-- worker-preflight: task-v4 -->

## Ownership

Direct runs need the operator's scope. Delegated runs require T3 Code, the caller's verified task-v4 guard, checked assignment and receipt. Accept in foreground before work and use its `enter` before every shell. Verify parent, operator request, setup, sign-in, inherited mode, checkout, issue, revision, owner and remaining allowance. Honor restrictions and stops. Hold on missing proof, trust prompts or exhausted limits. Extra cost needs separate run, account, purpose and limit approval. No Captain dependency.

A verified triage queue assignment inherits its attempt’s existing triage lock. Check ownership by heartbeat before reading and at return. Report only. Return routing facts and the proposed question with the result. The queue retains and releases this lock after readback and settlement. Otherwise follow direct ownership below.

One live assessment per issue in the coordinating clone. Use [worklock](templates/worklock.sh) with `acquire triage:<ref> <run>`, the assigned attempt or direct `id` and stable path-safe issue key. This lock is the lease. No label, assignee, new admission or charge. Skip locking in preview. Recheck under lock and `heartbeat` with the same arguments each step. On contention, expiry or ownership loss stop, preserve other owners and report who must reconcile. After readback `release` only your own lock on every exit. Leave settlement to the caller after verified exit and cleanup. Duplicate delivery reuses the verified outcome for that assignment. Never replay effects or release a successor's lock.
