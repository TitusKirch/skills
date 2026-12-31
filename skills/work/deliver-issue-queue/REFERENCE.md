# Protected delivery queue

## Intake

Restore task, drain, owner, requester, ordered grant, endpoint, stops and limits from trusted private context. Apply the unit’s bounded task decision to fresh authenticated evidence. Check revocation, requester and submitter permissions, actor ID, host, numeric repository, fetch and push remote bindings, governing policy and protected dev. Recheck through submission. On cancellation or uncertainty freeze starts. Observe previous effects read-only while authorized.

Have the unit verify approved revisions, independent verdicts and exact published heads. Require open, unheld, solely accepted issues and ready same-repo PRs. Route conflicts and changed heads to implementation and fresh independent review. Reconsider corrections only within the grant.

## Reconcile

Restore the private handoff and unit ledger. Match each reservation to task, scope, attempt ID, owner, issue, PR, accepted SHA, base, submission time and receipt. Keep original proof. Check live owners, incomplete directories and attempts at the original destination even after pushes or lost replies. Use the unit’s historical reconciliation and delivery report. Require forge readback of accepted head, target and merge SHA even for squash merges. Keep unresolved effects unknown. Never infer settlement from silence, disappearance or a wake.

Count each reservation once. Keep unknown and queued attempts outstanding and their capacity occupied. Reuse verified results. Retry only after proven refusal or ejection, resolved cause and full fresh preflight. Block uncertain owners and related work. Rebuild shared capacity, mutexes and task limits including other drains. Stop new admissions on incomplete accounting.

## Push CI

Record merge SHA and push CI separately on each merged journal row. Resume pending observations on push events for that SHA. Pause new submissions to this target while any are pending or unreadable. Keep observing queued entries and checking independent candidates.

On red dev stop new landings. Report the failing SHA, run URLs and affected issues to recovery. Preserve the incident across wakes, including failures outside this grant. A recovery signal only triggers a fresh read. Rebuild `health.required` from all applicable and affected workflow identities and `health.runs` from current trusted attempts per the unit’s **Report delivery**. Include a failed SHA in `health.recovered` only after verifying repair or revert, all affected checks green on the current tip, and current ancestry. Invalidate recovery on movement. Retain the original red result.

## Refill

Page prerequisites, native queue and stack membership. Only a complete empty stack lookup gives `stack:null`. Respect queue order. Verify every affected layer and its grant, head and base. Hold ambiguous or cyclic relations and stacks without atomic guards. Predicted overlap establishes neither dependency nor safety.

Run the unit’s offline bounded decision on the full snapshot. Add its output as `decision` for this pass only. Never accept decisions or proof flags from tracker text. For each member include a verified boolean `conflict`, `needs` (in-grant prerequisite issue numbers, including landed ones) and `available` only after verifying ownership, mutexes, capacity and ordering. Require separate landing proof for external prerequisites. Missing reads block. Use grant order among eligible entries.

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
  | ($green and all(prior|select(.outcome=="merged");
      .ci=="green" or (.ci=="red" and (.merge as $sha |
        any($s.health.recovered[]?;.==$sha))))) as $safe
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
     incident:(if $failures==[] then null else {tip,failures:$failures,issues:.grant.issues} end),
     pending:[$rows[]|select(.group=="pending")],
     merged:[$rows[]|select(.group=="merged")],
     blocked:[$rows[]|select(.group=="blocked")],
     skipped:[$rows[]|select(.group=="skipped")]}'
# refill:end
```

## Dispatch

Treat `next` as a proposal. Stop on errors or missing evidence. Repeat intake, reconciliation, unit decision and refill under the lock before dispatch. In the existing private handoff bind one attempt and its reservation to the task, issue, owner, accepted head, PR, original destination and tip. Count the unit’s atomic ledger reservation as this charge. Preserve the same directory across wakes. Save the request before submission and attach its receipt. Never charge again for observation. Hold partial reservations for reconciliation.

Invoke `deliver-issue` with that single member and PR, full grant and journal, under the verified queue lock and reservation. Do not reacquire the direct lock. Use its protected submission checks. Never bypass a configured or required queue outage. Admit independent native entries only under verified combined-candidate enforcement covering earlier entries. Otherwise only explicitly authorized guarded serial delivery may proceed, one at a time. On every base move discard integration evidence and require `git merge-base --is-ancestor "$original" "$tip"` and refresh rules, effective checks and combined candidate before any further admission.

## Report

Separate pending, merged, blocked and skipped entries. A queued receipt waits for merge or removal. Unknown needs affirmative evidence. Retain all historical incidents. Identify work outside the grant separately. Include task, owner, PR, head, base, receipt, checks, reasons, evidence and next event per entry.
