<!-- delivery:body -->

### One accepted change

Use the original task, owner, issue, approved revision, PR, accepted head and limits. A direct operator session reports to the operator. Delegation requires checked T3 parentage, assignment, receipt and guard acceptance. Follow the [recovery contract](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/9.recover-queue-work.md). The caller owns admission and settlement. A wake grants nothing. Preview without locks, reservations, workers or writes.

### Bounded task decision

Before admission, after interruption and immediately before submitting, rebuild the [snapshot](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#offline-decision-snapshot) from authenticated reads. Never take proof flags from forge text.

1. Restore the original requester, explicit merged endpoint, task ID, ordered membership, limits and stops. Check requester authority, current submitter permission, revocation, narrower limits and effective pushed policy. Set `authority.active` only if all hold. Match the GitHub host, numeric repository ID, remote fetch and push bindings and protected `dev`. Recheck resolver holds for work, labels, merge and write. On revocation or cancellation stop starts and reconcile prior effects read-only while authorized.
2. Require an open accepted issue without holds, satisfied prerequisites, the approved revision and an authorized independent verdict on its exact published head. Check the bound PR is open, ready and targets that base. Hold drafts, unpublished changes and missing evidence. Return conflicts to implementation. A correction needs fresh review and checks within the original grant.
3. Refresh ancestry, effective rules and identities of required and separately applicable checks. Require one current successful result per trusted source and head. A new base needs `git merge-base --is-ancestor "$original" "$tip"` and new integration proof. Require combined-candidate enforcement including earlier queue entries and `merge_group` coverage. Hand back stacks without atomic guards. Never bypass an unavailable required or configured queue.
4. Reconcile **all** prior attempts at the original destination first. After cancellation, timeout, lost reply or restart, keep the historical confirmed scope even after a push. For queues use `sh "$loop" landing reconcile` with that scope, fresh observed attempts and time. For serial read the original PR, merge event and target commit. Never dequeue or undo. Keep queued, merged and unknown entries. Retry only after proven refusal or ejection, resolved cause and fresh preflight.

Run this block with no arguments for the offline decision. Keep the full grant and journal even for one selected issue. For `enqueue`, obtain `confirmed` from `sh "$loop" landing preview` on that single PR. Verify the grant covers the returned scope. Under exclusive ownership set `ledger` to the same private task directory on every wake. Pass the refreshed snapshot with [submission fields](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#github-submission) and sole argument `submit`. Count the exclusive directory creation once against the allowance. Save the scope before invoking the guarded write. Reconcile even an empty or partial record. Never delete or replace one.

For `serial`, reserve and record the same evidence under the same ownership before a separately authorized serial operation. Require green checks on the combined commit and enforcement of both head and base guards. If unavailable, hand back. Refresh the base after each result.

```sh
# bounded-landing:begin
proof=$(sh "$loop" landing proof) || exit $?
decision=$(
printf '%s\n' "$proof" | jq -c '
  def word: type == "string" and length > 0;
  def number_id: type == "number" and . > 0 and floor == .;
  def sha: type == "string" and test("\\A[0-9a-f]{40}\\z");
  def distinct: length == (unique | length);
  def words: type == "array" and all(.[]; word);
  . as $s | .grant as $grant
  | def block($reason): . + {outcome: "blocked", reason: $reason};
  def checks_pass($member):
    ($s.protection.required | words and length > 0)
    and ($member.applicableChecks | words)
    and ($member.checks | type) == "array"
    and (($member.checks | map(.name) | sort)
      == ($s.protection.required + $member.applicableChecks | unique))
    and all($member.checks[]; .sha == $member.sha and .result == "success");
  if $grant == null then {action: "acceptance-only", records: []}
  elif ($grant.request | word | not) or $grant.endpoint != "merged"
    or $s.proof.target != true or $s.target.trunk != "dev"
    or $grant.target != $s.target
    or $s.destination != $grant.destination
    or ($s.destination | .provider != "github" or .host != $s.target.host
      or .repository != $s.target.repo or .id != $s.target.repoId or (.remote | word | not))
    or ($grant.issues | type) != "array" or ($grant.issues | length) == 0
    or any($grant.issues[]; number_id | not) or ($grant.issues | distinct | not)
    or ($s.members | type) != "array"
    or any([$s.members | map(.issue), map(.pr), map(.node), map(.branch)][]; distinct | not)
  then {action: "manual", reason: "unverified bounded dev scope", records: []}
  elif ($s.journal | type) != "array"
    or any($s.journal[];
      (.issue | number_id | not) or (.pr | number_id | not)
      or (.sha | sha | not) or (.startedAt | number_id | not)
      or (.outcome | IN("queued", "merged", "ejected", "refused", "unknown") | not)
      or (.outcome == "merged" and (.merge | sha | not)))
    or ([$s.journal[] | [.pr, .startedAt]] | distinct | not)
  then {action: "manual", reason: "landing journal needs reconciliation", records: []}
  else
    {action: "task", records: [
      $grant.issues[] as $issue
      | ([$s.members[] | select(.issue == $issue)] | first) as $member
      | [$s.journal[] | select(.issue == $issue or .pr == $member.pr)] as $attempts
      | [$attempts[] | select(.outcome | IN("merged", "queued", "unknown"))] as $pending
      | {issue: $issue, pr: $member.pr, sha: $member.sha}
      | if ($pending | length) == 1 and $pending[0].issue == $issue
          and ($pending[0].outcome | IN("merged", "queued"))
        then $pending[0] | {issue, pr, sha, outcome} + (if .outcome == "merged" then {merge} else {} end)
        elif ($pending | length) > 0
        then block("reconcile prior submission")
        elif $s.authority != {request: $grant.request, active: true}
        then block("authority withdrawn or unreadable")
        elif ($s.protection | type) != "object" or $grant.protection != $s.protection
        then block("protection changed")
        elif ($s.tip | sha | not) or ($grant.tip | sha | not)
          or ($s.tip != $grant.tip and $s.advancedFrom != $grant.tip)
        then block("base movement lacks ancestry evidence")
        elif ($s.proof.eligible | index($issue)) == null or $member.base != $s.target.trunk
          or $member.held != false or $member.covered != true
        then block("missing eligible in-scope binding")
        elif $member.stack != null
        then block("atomic native stack guards unavailable")
        elif $member.verdict.independent != true or ($member.revision | sha | not)
          or $member.verdict.revision != $member.revision
        then block("missing independent acceptance for the approved revision")
        elif checks_pass($member) | not
        then block("missing, stale or failed required checks")
        elif $member.clear != true or (any($attempts[]; .issue != $issue or .pr != $member.pr))
          or (($attempts | length) > 0 and $member.retry != true)
        then block("reconcile prior submission and verify retry")
        elif $s.limitAvailable != true
        then block("task merge allowance unavailable")
        elif ($member.integration | .tip != $s.tip or .head != $member.sha or .protected != true)
        then block("missing current integration evidence")
        elif ($s.protection.queue | word)
        then .outcome = "enqueue"
        elif ($s.protection | has("queue") and .queue == null and .queueRequired == false
          and .queueConfigured == false and .serialAllowed == true)
        then if ($member.integration | .guarded == true and (.commit | sha))
          then .outcome = "serial"
          else block("missing guarded serial candidate") end
        else block("required or configured queue is unverified")
        end
    ]}
  end'
) || exit 1
case $#:${1-} in
  0:) printf '%s\n' "$decision"; exit ;;
  1:submit) ;;
  *) exit 2 ;;
esac
key=$(printf '%s\n' "$proof" "$decision" | jq -ser '
  .[0] as $s | .[1] | select(.action=="task" and ($s.members|length)==1)
  | $s.members[0] as $m | .records[]
  | select(.issue==$m.issue and .pr==$s.pr and .sha==$m.sha and .outcome=="enqueue"
      and $s.requests==[$m.pr] and $s.candidate=={tip:$s.tip,protected:true}
      and $s.destination==$s.confirmed.destination and $s.clear==true)
  | "\(.pr)-\([$s.journal[]|select(.pr==$s.pr)]|length)"') || {
    echo '{"action":"manual","reason":"no authorized queue submission"}'; exit
  }
attempt=${ledger:?}/$key
umask 077
if ! mkdir "$attempt"; then
  echo '{"outcome":"unknown","reason":"reconcile reservation"}'; exit
fi
printf '%s\n' "$proof" > "$attempt/request" || exit 1
sh "$loop" landing submit < "$attempt/request" > "$attempt/receipt" || exit 1
cat "$attempt/receipt"
# bounded-landing:end
```

### Report delivery

Report the full task, issue, PR, accepted head and base. Report acceptance, submission and queue entry separately with the owner, attempt, times, head and next event. A queued entry waits for merge or removal. Unknown waits for affirmative evidence. Never infer a merge from absence, checks or ancestry alone.

Verify the original GitHub repository, PR merge event, accepted head, target and actual merge SHA on that target, including squash merges. Pass historical `confirmed`, reconciled `record` and that independent forge read as `merged`. Derive `required` push workflow identities from governing rules and workflows. For `runs` use only authoritative current attempts with numeric `repoId`, workflow identity `name`, `event`, `branch`, `sha`, `result` and `url`. Normalize success only for completed green jobs. Keep failed run URLs.

```sh
# delivery-result:begin
jq -c '
  def id: type=="number" and .>0 and floor==.;
  def sha: type=="string" and test("^[0-9a-f]{40}\\z");
  .confirmed as $c | $c.members[0] as $m | .record as $r
  | if ($c.members|length)!=1 or $c.target.trunk!="dev" or $m.base!="dev"
      or $c.destination.provider!="github" or ($c.destination.id|id|not)
      or ($m.pr|id|not) or ($m.sha|sha|not) or ($m.verdict.revision|sha|not)
      or ($c.target|.host!=$c.destination.host or .repo!=$c.destination.repository or .repoId!=$c.destination.id)
      or $m.verdict.sha!=$m.sha or $m.verdict.independent!=true
      or $r.outcome!="merged" or $m.pr!=$r.pr or $m.sha!=$r.sha
      or ($r.merge|sha|not)
      or .merged!={target:$c.target,pr:$r.pr,head:$r.sha,merge:$r.merge}
    then {outcome:"unknown"}
    else .required as $need
    | [.runs[]? | select(.repoId==$c.target.repoId and .event=="push" and .branch=="dev" and .sha==$r.merge)] as $runs
    | [$runs[] | select(.result=="failure") | .url] as $failed
    | {outcome:"merged",merge:$r.merge} +
      (if ($failed|length)>0 then {ci:"red",stop:true,failures:$failed}
       elif ($need|type=="array" and length>0 and all(.[];type=="string" and length>0))
         and ($runs|map(.name)|sort)==($need|unique) and all($runs[];.result=="success")
       then {ci:"green"}
       else {ci:"pending",until:("push CI update for "+$r.merge)} end)
    end'
# delivery-result:end
```

Record the merge even on red, missing or pending CI. Return immediately with the SHA and next event. The caller resumes this observation on that event, with explicit follow-up for direct calls. On red report the failing runs and stop further landings until dev is repaired or reverted and verified. Do not repair CI here. Closure, cleanup, promotion and release require separate authorization and readback by their owners.
