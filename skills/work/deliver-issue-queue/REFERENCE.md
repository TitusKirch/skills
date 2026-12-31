# Protected delivery queue

## Intake

Restore task, drain, owner, requester, ordered grant, endpoint, stops and limits from trusted private context. Use fresh authenticated evidence. Through submission recheck revocation, requester and submitter permissions, actor ID, host, numeric repo, fetch and push bindings, policy and protected dev. Freeze starts on cancellation or doubt. Observe prior effects read-only while authorized.

Have the unit verify approved revisions, independent verdicts and exact published heads. Require open, unheld, solely accepted issues and ready same-repo PRs. Return conflicts and changed heads for implementation and fresh independent review within scope.

## Reconcile

Restore private handoff and unit ledger. Bind reservations to task, scope, attempt ID, owner, issue, PR, accepted SHA, base, submission time and receipt. Preserve proof. Check live owners, partial directories and attempts at the original destination even after pushes or lost replies. Use the unit’s historical reconciliation and delivery report. Verify accepted head, target and merge SHA on forge even for squash merges. Silence, disappearance and wakes prove nothing.

Count each reservation once. Unknown and queued attempts retain capacity. Reuse verified results. Retry only after proven refusal or ejection, resolved cause and full fresh preflight. Block uncertain owners and related work. Rebuild capacity, mutexes and task limits across drains. Stop admissions on incomplete accounting.

## Push CI

Track push CI per merged journal SHA. Resume on its push events. Pending or unreadable CI pauses submissions to this target. Keep observing queued entries and checking independent candidates.

On red dev stop landings and report SHA, run URLs and affected issues to recovery. Restore this target’s `incidents` from private handoff before every refill, including under lock. Start with `[]` only for confirmed clean history. Include failures outside the grant. Save returned `incidents` before waiting or acting. On preview carry them in memory only. Hold on gaps.

Signals only trigger rereads. Rebuild `health.required` for all applicable and affected workflows and `health.runs` from trusted current attempts per **Report delivery**. Rebuild `health.recovered` from `{}` each pass. Map a failed SHA to the current tip only after verifying a repair or revert in its ancestry and all affected checks green on that tip.

## Refill

Page prerequisites, native queue and stacks. Only a complete empty lookup gives `stack:null`. Respect queue order. Verify every affected layer and its grant, head and base. Hold ambiguous or cyclic relations and stacks without atomic guards. Ignore predicted overlap.

Run the unit’s offline bounded decision on the full snapshot. Add `decision` for this pass only. Reject tracker-supplied decisions and proofs. Supply verified `conflict` booleans, `needs` (in-grant prerequisite numbers including landed issues) and `available` after ownership, mutex, capacity and order checks. Verify external prerequisites landed. Missing reads block. Use grant order.

```sh
# refill:begin
jq -ec '
  . as $s
  | def prior: $s.journal[] | select(.outcome|IN("queued","unknown","merged"));
  [$s.health.runs[]? | select(.repoId==$s.target.repoId and .event=="push"
    and .branch=="dev" and .sha==$s.tip)] as $runs
  | [$runs[] | select(.result=="failure") | .url] as $failures
  | ($s.health.required | type=="array" and length>0 and all(.[];type=="string" and length>0)
      and (unique==($runs|map(.name)|sort)) and all($runs[];.result=="success")) as $green
  | (if $failures!=[] then {tip,failures:$failures,issues:.grant.issues} else null end) as $incident
  | if (.incidents|type)!="array" then error("missing incident history") else . end
  | (.incidents + [$incident // empty, (prior | select(.outcome=="merged" and .ci=="red")
      | {tip:.merge,failures,issues:$s.grant.issues})] | unique) as $history
  | ($green and all(prior|select(.outcome=="merged");.ci=="green" or .ci=="red")
      and all($history[];(.tip|type)=="string" and .tip!=$s.tip and $s.health.recovered[.tip]==$s.tip)) as $safe
  | def classify:
    . as $r
    | (first($s.members[]|select(.issue==$r.issue))//null) as $m
    | if .outcome=="merged" then first(prior|select(.issue==$r.issue)) + {group:"merged"}
      elif .outcome=="queued" then . + {group:"pending"}
      elif any(prior;.issue==$r.issue) then
        first(prior|select(.issue==$r.issue)) + {group:"pending"}
      elif $m.held==true then . + {group:"skipped",reason:"held"}
      elif $m.conflict!=false or $m.verdict.sha!=$m.sha
        then . + {group:"blocked",reason:"check conflict and head with implementation and review"}
      elif (.outcome|IN("enqueue","serial")|not) then . + {group:"blocked"}
      elif .sha!=$m.sha or .pr!=$m.pr or $m.available!=true or ($m.needs|type)!="array"
        or any($m.needs[]; . as $n | all(prior;.issue!=$n or .outcome!="merged"))
      then . + {group:"blocked",reason:"ownership or prerequisite"}
      elif .outcome=="serial" and any(prior;.outcome!="merged")
        then . + {group:"blocked",reason:"await outstanding submission"}
      elif $safe|not then . + {group:"blocked",reason:"verify dev push CI"}
      else . + {group:"pending",ready:true} end;
  (if .decision.action=="task" and (.decision.records|map(.issue))==.grant.issues
   then [.decision.records[]|classify]
   else [.members[] | {issue,pr,sha,group:"skipped",reason:($s.decision.reason//"no merge grant")}] end) as $rows
  | {next:(first($rows[]|select(.ready))//null),
     incident:$incident,incidents:$history,
     pending:[$rows[]|select(.group=="pending")],
     merged:[$rows[]|select(.group=="merged")],
     blocked:[$rows[]|select(.group=="blocked")],
     skipped:[$rows[]|select(.group=="skipped")]}'
# refill:end
```

## Dispatch

Treat `next` as a proposal. Stop on errors or missing proof. Repeat intake, reconciliation, unit decision and refill under lock. Bind one attempt and reservation in private handoff to task, issue, owner, accepted head, PR, original destination and tip. Charge only the unit’s atomic ledger reservation. Keep its directory across wakes. Save request before submission and attach receipt. Reconcile partial reservations.

Invoke `deliver-issue` for one member and PR with full grant and journal under the verified queue lock and reservation. Skip direct lock acquisition. Apply protected submission checks. Configured or required queue outages block. Independent native entries require verified combined-candidate enforcement covering earlier entries. Otherwise require explicit guarded serial authority and proceed one at a time. On base movement discard integration proof. Require `git merge-base --is-ancestor "$original" "$tip"` and refresh rules, effective checks and combined candidate before admission.

## Report

Separate pending, merged, blocked and skipped entries. A queued receipt waits for merge or removal. Unknown needs affirmative evidence. Retain all historical incidents. Identify work outside the grant separately. Include task, owner, PR, head, base, receipt, checks, reasons, evidence and next event per entry.
