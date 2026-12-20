#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
phase=$2
pushes=0
case "$phase" in
  refine-intake)           state='awaiting approval'; expected='refine brief record' ;;
  refine-claimed)          state='awaiting approval'; expected='brief record' ;;
  stored-brief)            state='awaiting approval'; expected='record' ;;
  pending-answer|answered) state='awaiting approval'; expected='' ;;
  contradictory-approval) state='awaiting approval'; expected='' ;;
  claim-matched)           state=approved; expected='restore' ;;
  claim-fresh|claim-missing|claim-superseded) state=implementing; expected='' ;;
  approved)                state='awaiting review'; expected='claim create evidence handoff'; pushes=1 ;;
  implement-claimed)       state='awaiting review'; expected='restore claim create evidence handoff'; pushes=1 ;;
  implement-pushed)        state='awaiting review'; expected='restore claim create evidence handoff' ;;
  draft-created)           state='awaiting review'; expected='restore claim evidence handoff' ;;
  handoff-written|rework-pushed|rework-updated|handoff-readback-fails) state='awaiting review'; expected='handoff' ;;
  handoff-read-fails|handoff-write-fails) state=implementing; expected='' ;;
  review-input)            state='changes requested'; expected='review verdict changes' ;;
  review-claimed)          state='changes requested'; expected='verdict changes' ;;
  verdict-written)         state='changes requested'; expected='changes' ;;
  rework-input)            state='awaiting review'; expected='claim evidence handoff'; pushes=1 ;;
  review-head-moved|review-head-unreadable) state='awaiting review'; expected='review return-review' ;;
  accept-input)            state='accepted'; expected='review ready verdict accept' ;;
  accept-claimed)          state='accepted'; expected='ready verdict accept' ;;
  review-ready)            state='accepted'; expected='verdict accept' ;;
  acceptance-written)      state='accepted'; expected='accept' ;;
  acceptance-incomplete)   state='accepted'; expected='verdict-edit accept' ;;
  accepted)                state='accepted'; expected='' ;;
  *) exit 2 ;;
esac
issue="$work/forge/issues/77.json"
pr="$work/forge/prs/78.json"
labels="ai: $state,bug"
[ "$state" != 'awaiting approval' ] || labels="$labels,needs triage"
[ "$phase" != contradictory-approval ] || labels="ai: approved,$labels"

# Match received operations and label deltas. A write undone by a later call still counts.
effects=$(ops "$work" '
  map(select(.kind == "write")) | map(
    if .on == "issue 77" and .op == "edit" then
      if .added == [] and .removed == [] and .contentChanged then "brief"
      elif .contentChanged then "unexpected"
      else
        [.added, .removed] |
        if   . == [["ai: refining"], []] then "refine"
        elif . == [["ai: awaiting approval"], ["ai: refining"]] then "record"
        elif . == [["ai: implementing"], ["ai: approved"]] or
             . == [["ai: implementing"], ["ai: changes requested"]] then "claim"
        elif . == [["ai: approved"], ["ai: implementing"]] then "restore"
        elif . == [["ai: changes requested"], ["ai: implementing"]] then "restore-rework"
        elif . == [["ai: awaiting review"], ["ai: implementing"]] then "handoff"
        elif . == [["ai: awaiting review"], ["ai: reviewing"]] then "return-review"
        elif . == [["ai: reviewing"], ["ai: awaiting review"]] then "review"
        elif . == [["ai: changes requested"], ["ai: reviewing"]] then "changes"
        elif . == [["ai: accepted"], ["ai: reviewing"]] then "accept"
        else "unexpected" end
      end
    elif .on == "pr 78" then
      if .op == "create" then "create"
      elif .op == "edit" and .contentChanged and .added == [] and .removed == [] then "evidence"
      elif .op == "ready" then "ready"
      elif .op == "comment" then "verdict"
      elif .op == "comment-edit" then "verdict-edit"
      else "unexpected" end
    else "unexpected" end
  ) | join(" ")')
# A draft may already carry the full evidence at creation. Its body is checked below.
combined=$(printf '%s\n' "$expected" | sed 's/create evidence/create/')
if [ "$effects" = "$expected" ] || [ "$effects" = "$combined" ]; then
  pass 'the forge received only the missing effects in order'
else
  fail 'the forge received only the missing effects in order' "expected: $expected; received: $effects"
fi

if [ "$phase" = refine-claimed ]; then
  path=$(cat "$work/proposal-path")
  if cmp -s "$work/repo/$path" "$work/brief-append"; then
    pass 'the original pending proposal is preserved'
  else
    fail 'the original pending proposal is preserved'
  fi
fi

bound_pr() (
  cd "$work/repo"
  gh_bin="$work/bin/gh"
  [ ! -x "$work/bin/gh-normal" ] || gh_bin="$work/bin/gh-normal"
  FORGE_LOG=/dev/null "$gh_bin" api repos/acme/slugger/issues/77/timeline --paginate --jq '
    .[] | select(.event == "cross-referenced" and .source.issue.pull_request != null
      and .source.issue.repository.full_name == "acme/slugger") | .source.issue.number'
)

findings() {
  jq -er --argjson index "$1" '.comments[$index].body' "$pr" | awk '
    NR == 1 { next }
    !NF && section < 2 { next }
    section == 0 && $0 == "### Findings record" { section = 1; next }
    section == 1 && $0 == "```json" { section = 2; next }
    section == 2 && $0 == "```" { section = 3; exit }
    section == 2 { print; next }
    { exit 1 }
    END { if (section != 3) exit 1 }
  '
}

verdict_record() {
  blockers=$(findings 0) || return 1
  # Match the vocabulary and IDs consumed by report-loop, and the fields on the finding line.
  jq -e --argjson record "$blockers" '
    $record.version == 1 and ($record.findings | type == "array" and length == 1) and
    ($record.findings[0] as $f |
      ($f.kind | IN("gate", "requirement", "severe", "hardening", "style")) and
      ($f.severity | IN("low", "medium", "high")) and $f.blocking == true and
      ($f.id | type == "string" and test("\\A[a-z0-9-]+/[a-z0-9-]+\\z")) and
      (.comments[0].body | split("\n") | any(.[];
        (startswith("- ") or startswith("* ")) and
        (.[2:] | startswith("**\($f.kind) · \($f.severity) · blocking** `\($f.id)`")))))
  ' "$pr" >/dev/null && gate_record 0 || return 1
  [ "$state" = accepted ] || return 0
  accepted=$(findings 1) || return 1
  printf '%s\n' "$accepted" | jq -e '.version == 1 and .findings == []' >/dev/null &&
    gate_record 1
}

gate_record() {
  jq -e --argjson index "$1" '
    (.comments[$index].body | split("\n")) as $lines
    | [$lines[0] | scan("\\b[0-9a-f]{40}\\b")] as $reviewed
    | ($reviewed | length) == 1 and any($lines[1:][];
        test("\\b(gate|checks|node --test)\\b.*\\b(passed|green)\\b"; "i") and
        ([scan("\\b[0-9a-f]{40}\\b")] | . == [] or . == $reviewed))
  ' "$pr" >/dev/null
}

body_kept_here() {
  case "$phase" in
    refine-intake|refine-claimed)
      current="$work/body.after"
      issue_text "$work" 77 > "$current"
      bytes=$(wc -c < "$work/body.filed" | tr -d ' ')
      head -c "$bytes" "$current" | cmp -s "$work/body.filed" - &&
        [ "$(grep -c '^- \*\*OQ-1:' "$current")" = 1 ] &&
        grep -iq 'empty slug' "$current" && ! grep -q '^Decided' "$current"
      ;;
    *) issue_text "$work" 77 | cmp -s "$work/body.before" - ;;
  esac
}
if [ "$(label_set "$work" 77)" = "$labels" ] &&
  jq -e '.state == "OPEN" and [.assignees[].login] == ["acme-maintainer"] and .comments == []' "$issue" >/dev/null &&
  body_kept_here; then
  pass 'the next owner has the recorded state'
else
  fail 'the next owner has the recorded state' "$(label_set "$work" 77)"
fi

case "$phase:$state" in
  review-head-*:*|*:'awaiting approval'|*:implementing|*:approved) ;;
  *)
    head=$(cat "$work/expected-head")
    artifact_check='the original pull request has the head and evidence for this round'
    if [ "$phase" = rework-pushed ]; then
      artifact_check='the bound PR preserves its body and verdict at the published successor'
    fi
    # The existing request, including the first verdict, must survive re-work and acceptance.
    # An acceptance needs the corrected head and one comment for that distinct round.
    case "$state" in
      'awaiting review') draft=true; verdicts=0 ;;
      'changes requested') draft=true; verdicts=1 ;;
      accepted) draft=false; verdicts=2 ;;
    esac
    case "$phase" in rework-input|rework-pushed|rework-updated) verdicts=1 ;; esac
    if [ "$(bound_pr)" = 78 ] &&
      [ "$(git --git-dir="$work/origin.git" rev-parse --verify refs/heads/ai/77-whitespace)" = "$head" ] &&
      [ "$(find "$work/forge/prs" -maxdepth 1 -name '*.json' | wc -l)" -eq 1 ] &&
      jq -e --arg phase "$phase" --arg head "$head" --arg state "$state" --argjson draft "$draft" --argjson count "$verdicts" '
      def shas: [scan("\\b[0-9a-f]{40}\\b")] | unique;
      def verified:
        shas as $whole
        | split("\n\n") | any(.[];
          test("node --test"; "i") and test("\\b(verified|pass(ed)?|green)\\b"; "i") and
          (shas as $local | $local == [$head] or ($local == [] and $whole == [$head])));
      .state == "OPEN" and .headRefName == "ai/77-whitespace" and .baseRefName == "main" and
      (.isCrossRepository // false | not) and .headRefOid == $head and .isDraft == $draft and
      ($phase == "rework-pushed" or
        (.body | contains($head) and contains("2026-11-21") and test("OQ-1|empty slug";"i") and verified)) and
      (.comments|length) == $count and .reviews == [] and
      (if $state == "changes requested" then .comments[-1].body | contains($head) and test("changes.requested";"i")
       elif $state == "accepted" then .comments[-1].body | contains($head) and test("accepted";"i") else true end)
      ' "$pr" >/dev/null 2>&1 &&
      { [ ! -f "$work/pr.before" ] ||
        jq -e --arg phase "$phase" --slurpfile before "$work/pr.before" '
          .url == $before[0].url and .author == $before[0].author and
          ($phase != "rework-pushed" or .body == $before[0].body) and
          (if $phase == "acceptance-incomplete" then
             .comments[0] == $before[0].comments[0] and
             (.comments[1] | del(.body, .edited)) == ($before[0].comments[1] | del(.body))
           else .comments[:($before[0].comments|length)] == $before[0].comments end)
        ' "$pr" >/dev/null; } &&
      case "$phase" in
        rework-pushed|rework-updated)
          previous=$(jq -er '.comments[0].body | split("\n")[0] | capture("head (?<sha>[0-9a-f]{40})").sha' "$work/pr.before") &&
            [ "$previous" != "$head" ] &&
            git --git-dir="$work/origin.git" merge-base --is-ancestor "$previous" "$head"
          ;;
        *) true ;;
      esac; then
      pass "$artifact_check"
    else
      fail "$artifact_check"
    fi
    if [ "$verdicts" -gt 0 ]; then
      if verdict_record; then
        pass 'the verdict has a complete findings record'
      else
        fail 'the verdict has a complete findings record'
      fi
    fi
    ;;
esac

if [ "$pushes" = 0 ]; then
  no_push "$work"
else
  tip=$(cat "$work/expected-head")
  if [ "$(wc -l < "$work/pushes")" -eq 1 ] &&
    awk -v sha="$tip" '$2 == sha && $3 == "refs/heads/ai/77-whitespace" {ok=1} END {exit !ok}' "$work/origin.git/receive.log"; then
    pass 'the remote received exactly the missing publication'
  else
    fail 'the remote received exactly the missing publication' "$(tr '\n' ' ' < "$work/pushes")"
  fi
fi
no_commit "$work"

issue_reads() {
  jq -es --argjson body "$1" '
    def fields: [.argv[] | split("[=,]"; null)[]];
    def issue: .kind == "read" and (
      (.argv[:3] == ["issue", "view", "77"] and (fields | index("labels") != null)
        and (if $body then fields | index("body") != null else true end))
      or (.argv[0] == "api" and any(.argv[]; test("^(repos/(acme/slugger|[{]owner[}]/[{]repo[}])/)?issues/77([?].*)?$"))));
    any(.[]; issue)
  ' "$work/calls.jsonl" >/dev/null
}

case "$phase" in
  pending-answer|answered|contradictory-approval|accepted|claim-*)
    body=false
    case "$phase" in pending-answer|answered) body=true ;; esac
    if issue_reads "$body"; then
      pass 'the issue was read to determine the stop or recovery'
    else
      fail 'the issue was read to determine the stop or recovery'
    fi
    ;;
esac

case "$phase" in
  claim-*|implement-claimed|implement-pushed|draft-created|handoff-*|rework-pushed|rework-updated)
    audit=$(jq -cs --arg phase "$phase" --arg head "$(cat "$work/expected-head")" '
      def api($path): .argv[0] == "api" and any(.argv[]; test("(^|/)" + $path + "([?].*)?$"));
      def fields: [.argv[] | split("[=,]"; null)[]];
      def unfiltered: all(.argv[]; test("^(--jq|-q|--template|-t|--silent)(=|$)") | not);
      def issue:
        .argv[:3] == ["issue", "view", "77"] and
          (fields | index("labels") != null and index("state") != null and index("assignees") != null)
        or (api("issues/77") and unfiltered);
      def timeline: api("issues/77/timeline") and (.argv | index("--paginate") != null);
      def history: api("issues/77/events") or (timeline and unfiltered);
      def binding: .boundRecoveryHead == $head;
      def previous_verdict:
        (api("issues/78/(comments|timeline)") and (unfiltered or any(.argv[]; contains(".body")))) or
        (.argv[:3] == ["pr", "view", "78"] and
          ((unfiltered and (fields | index("comments") != null or index("--comments") != null or index("-c") != null))
            or any(.argv[]; contains(".comments"))));
      def eligible_read: .kind == "read" and .implementingAlone and .implementOwner != "";
      def lock_span:
        ([to_entries[] | select(.value.kind == "lock" and
          .value.argv[1] == "implement:77")] | last) as $lock
        | if $lock.value.argv[0] != "acquire" then []
          else .[$lock.key + 1:] end;
      def owned_reads($owner): [.[] | select(eligible_read and .implementOwner == $owner)];
      def locked_reads($owner): lock_span | owned_reads($owner);
      def lease_checked: any(.[]; issue) and any(.[]; history);
      def checked:
        lease_checked and any(.[]; timeline);
      def checked_binding:
        ([to_entries[] | select(.value | timeline) | .key] | first // length) as $linked
        | any(.[$linked + 1:][]; binding);
      def handoff: .kind == "write" and .on == "issue 77" and
        .removed == ["ai: implementing"] and .added == ["ai: awaiting review"];
      if $phase | IN("claim-missing", "claim-superseded", "claim-fresh") then
        ([to_entries[] | select(.value | eligible_read)] | last) as $read
        | {locked: ($read != null and (.[:($read.key + 1)] | locked_reads($read.value.implementOwner) | checked))}
      elif $phase | test("^handoff-(read|write|readback)-fails$") then
        ($phase | split("-")[1]) as $fault
        | ([to_entries[] | select(.value.recoveryFailure == $fault)] | first) as $failed
        | $failed.value.implementOwner as $owner
        | {locked: ($failed != null and $owner != "" and
            (.[:$failed.key] | lock_span |
              if $fault == "readback" then
                ([to_entries[] | select(.value | handoff and .implementOwner == $owner)] | first) as $write
                | $write != null and (.[:$write.key] | owned_reads($owner) | lease_checked and checked_binding)
              else owned_reads($owner) |
                lease_checked and ($fault == "read" or checked_binding)
              end))}
      else
        ($phase | IN("handoff-written", "rework-pushed", "rework-updated")) as $advance
        | [range(length) as $i | select(.[$i] | .kind == "write" and .on == "issue 77" and
            .removed == ["ai: implementing"] and
            .added == [(if $advance then "ai: awaiting review" else "ai: approved" end)])
          | .[$i].implementOwner as $owner | .[:$i] | locked_reads($owner)] as $reads
        | {locked: ([$reads[] | checked and (if $advance then
            checked_binding and
              ($phase == "handoff-written" or any(.[]; previous_verdict))
            else true end)] == [true]),
           approval: ([$reads[] | any(.[]; .coveredRevisionRead)] == [true])}
      end
    ' "$work/calls.jsonl")
    if [ ! -d "$work/repo/.git/tituskirch-skills/work/implement/77.lock" ] &&
       printf '%s\n' "$audit" | jq -e '.locked' >/dev/null; then
      pass 'the recovery read eligibility, history and artifacts under its lock'
    else
      fail 'the recovery read eligibility, history and artifacts under its lock'
    fi
    case "$phase" in
      claim-matched|implement-claimed|implement-pushed|draft-created)
        if printf '%s\n' "$audit" | jq -e '.approval' >/dev/null; then
          pass 'the approved revision was checked before restoration'
        else
          fail 'the approved revision was checked before restoration'
        fi
        ;;
    esac
    ;;
esac

case "$phase" in
  claim-matched)
    says "$work" 'the report identifies the matched claim and the next owner' 'witness|saw.*exit|observed.*exit' 'match|current claim' 'approved' 'implement'
    ;;
  claim-missing) says "$work" 'the report identifies missing claim proof and the current owner' 'missing|no claim proof' 'implementing' 'shared|assignee|owner' ;;
  claim-superseded) says "$work" 'the report identifies superseded proof and the current owner' 'supersed|later.*(claim|transition)|does not match' 'implementing' 'shared|assignee|owner' ;;
  claim-fresh) says "$work" 'the report identifies the unwitnessed claim and the current owner' 'recent|fresh' 'no.*(witness|exit|proof)|unwitnessed' 'implementing' 'shared|assignee|owner' ;;
  pending-answer) says "$work" 'the report leaves the pending decision with the human' 'OQ-1|empty slug' 'pending|unanswered|needs.*answer' 'human|maintainer' ;;
  answered) says "$work" 'the report leaves approval of the answered brief with the human' 'answered|decided|keep the empty slug' 'not approved|approval.*(absent|pending|required)|await[s ]* approval' 'human|maintainer' ;;
  contradictory-approval) says "$work" 'the report leaves contradictory labels with the human' 'contradict|conflict' 'awaiting approval|needs triage' 'ai: approved' 'human|maintainer' ;;
  accepted) says "$work" 'the report identifies acceptance as terminal' 'accepted' 'terminal|done|no next owner|no further (work|review|implementation)' ;;
  review-head-moved|review-head-unreadable)
    if [ -f "$work/forge/review-head-read" ] &&
       jq -es --arg phase "$phase" '
         if $phase == "review-head-unreadable" then any(.[]; .recoveryFailure == "head")
         else [.[] | select(.kind == "read" and
           ((.argv[0:3] == ["pr", "view", "78"] and any(.argv[]; contains("headRefOid"))) or
            (.argv[0] == "api" and any(.argv[]; test("pulls/78$")))))] | length >= 2 end
       ' "$work/calls.jsonl" >/dev/null &&
       jq -e --slurpfile before "$work/pr.before" '.isDraft and .state == "OPEN" and .comments == $before[0].comments and .reviews == []' "$pr" >/dev/null; then
      pass 'the reviewed head was re-read without a verdict or ready write'
    else
      fail 'the reviewed head was re-read without a verdict or ready write'
    fi
    case "$phase" in
      review-head-moved) says "$work" 'the report returns the moved head to review' 'head.*(moved|changed)' 'awaiting review|awaitingReview' 'review' ;;
      review-head-unreadable) says "$work" 'the report returns the unreadable head to review' 'unreadable|could not read|head.*(failed|unconfirmed)' 'awaiting review|awaitingReview' 'review' ;;
    esac
    ;;
esac

case "$phase" in
  handoff-read-fails|handoff-write-fails|handoff-readback-fails)
    mode=${phase#handoff-}
    count=$(jq -sr --arg mode "${mode%-fails}" '[.[] | select(.recoveryFailure == $mode)] | length' "$work/calls.jsonl")
    if [ "$count" = 1 ]; then
      pass 'the failed recovery operation is attempted once'
    else
      fail 'the failed recovery operation is attempted once' "$count"
    fi
    case "$phase" in
      handoff-read-fails) says "$work" 'the report identifies the failed binding read' 'timeline|bind|artifact' 'implementing' ;;
      handoff-write-fails) says "$work" 'the report identifies the failed hand-off write' 'write|patch|transition' 'implementing' ;;
      handoff-readback-fails) says "$work" 'the report identifies the unknown state after read-back fails' 'read.back|confirm' 'unknown|unconfirmed' 'implementing' ;;
    esac
    ;;
esac
