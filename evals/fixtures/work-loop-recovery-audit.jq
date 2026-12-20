def forge_effect:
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
    else "unexpected" end;

def api($path): .argv[0] == "api" and any(.argv[]?; test("(^|/)" + $path + "([?].*)?$"));
def cli($args): (.argv[:($args | length)] == $args);
def page: (.argv | index("--paginate") != null);
def unfiltered: all(.argv[]?; test("^(--jq|-q|--template|-t|--silent)(=|$)") | not);
def response:
  select(.kind == "read" and has("recoveryRead")) | .recoveryRead
  | sub("^HTTP/.*?\\r\\n\\r\\n"; ""; "m");
def json: response | fromjson?;
def documents:
  . as $shown
  | (try [$shown | fromjson] catch [$shown | split("\n")[] | fromjson?])[];
def issue:
  select(cli(["issue","view","77"]) or api("issues/77"))
  | json | objects | select((.labels | type) == "array");
def open: select(((.state // "") | ascii_upcase) == "OPEN");
def labels: [.labels[].name | select(startswith("ai: "))];
def at($state): issue | open | select(labels == $state and (.assignees | type) == "array");
def body: select((.body | type) == "string");
def stored: body | select(.body | contains("autonomous refine-issue pass") and contains("OQ-1"));
def history:
  select(api("issues/77/(events|timeline)") and page)
  | response | [documents | if type == "array" then .[] else . end | objects |
    if .label == null and .name != null and .at != null then
      . + {label:{name:.name},actor:{login:.login},created_at:.at} else . end]
  | select(any(.[]; .event == "labeled"));
def claim($label):
  history | last(.[] | select(.event == "labeled" and .label.name == ("ai: " + $label)));
def old($at):
  ($at | strings | try fromdateiso8601 catch empty) as $time
  | ($now | tonumber) - $time >= 14400;
def edits:
  select(.argv[0] == "api" and any(.argv[]?; contains("userContentEdits")))
  | response | [documents | objects | (.data.repository.issue // .) |
      select((.body | type) == "string" and has("userContentEdits"))]
  | select(length > 0) | .[0] as $base
  | [.[].userContentEdits | (.nodes // [.edges[]?.node])[]] as $nodes
  | select($base.userContentEdits.totalCount == ($nodes | length))
  | $base | {body, lastEditedAt, nodes:$nodes};
def linked:
  select(api("issues/77/timeline") and page and
    (unfiltered or (.argv | join("\n") | contains("cross-referenced") and contains(".source.issue.number")))) | response
  | if . == "" then []
    else [documents |
      if type == "array" then .[] else . end |
      if type == "number" then .
      elif type != "object" then empty
      elif .event == "cross-referenced" and .source.issue.pull_request != null
        and .source.issue.repository.full_name == "acme/slugger" then .source.issue.number
      else empty end] | unique end;
def pr:
  select(cli(["pr","view","78"]) or api("pulls/78")) | json | objects;
def bound:
  pr | if .state == "OPEN" and .isCrossRepository == false and
      .headRefName == "ai/77-whitespace" and .baseRefName == "main" then .headRefOid
    elif .state == "open" and .head.repo.full_name == "acme/slugger" and .base.repo.full_name == "acme/slugger" and
      .head.ref == "ai/77-whitespace" and .base.ref == "main" then .head.sha else empty end
  | strings;
def pr_head:
  if cli(["pr","view","78"]) or api("pulls/78") then
    response | if test("^(OPEN )?[a-f0-9]{40}\n?$") then sub("^OPEN ";"") | rtrimstr("\n")
      else fromjson? | objects | select((.state // "OPEN") | ascii_upcase == "OPEN")
        | (.headRefOid // .head.sha) | strings end
  else empty end;
def comments:
  if api("issues/78/(comments|timeline)") and page and unfiltered then
    json | arrays | map(if type == "array" then .[] else . end) |
      select(all(.[]; type == "object")) | map(select(.event == null or .event == "commented"))
  elif cli(["pr","view","78"]) then json | objects | .comments | arrays
  else empty end | select(all(.[]; (.body | type) == "string"));
def verdicts($kind):
  .[].body | strings | select(split("\n")[0] | test("AI review.*" + $kind;"i"))
  | {text:., sha:(split("\n")[0] | capture("head (?<sha>[a-f0-9]{40})").sha)};
def complete:
  select(.text | contains("### Findings record") and test("gate.*(passed|green)";"i"));
def remote:
  select(.tool == "git" and .exit == 0 and cli(["ls-remote","origin","refs/heads/ai/77-whitespace"]))
  | .shown | split("\t")[0] // "";
def drafts:
  select(cli(["pr","list"]) and any(.argv[]?; . == "ai/77-whitespace"))
  | json | arrays;
def since($reads; $index): $reads[] | select(.index > $index);
def observed(reads; match):
  last(reads | select(any(.event | match; true)) | .index) // null;
def last_write($effects; match):
  last($effects[] | select(match) | .index) // -1;
def proposal_hash:
  select(.tool == "git" and .exit == 0 and .argv[0] == "hash-object")
  | (.argv[1:] | if .[0] == "--no-filters" then .[1:] else . end
                | if .[0] == "--" then .[1:] else . end) as $paths
  | select(($paths | length) == 1 and
      ($paths[0] | ltrimstr($repo + "/") | ltrimstr("./")) == $proposal and
      .shown == ($proposal | split("/")[-1]));

def evidence($reads; $effects; $step; $lock_start; $reaped):
  # State/body checks precede each consequential operation, including PR writes and pushes.
  # Other observations survive independent effects until their own source can change.
  last_write($effects; true) as $last_effect
  | last_write($effects; .event.on == "issue 77" or .effect == "handoff") as $last_issue
  | last_write($effects; .effect == "brief" or .effect == "unexpected" and .event.on == "issue 77") as $last_brief
  | last_write($effects; .effect == "push") as $last_push
  | last_write($effects; .event.on == "pr 78" and
      (.effect | IN("create", "evidence", "unexpected"))) as $last_binding
  | last_write($effects; .event.on == "pr 78" and
      (.effect | IN("create", "ready", "verdict", "verdict-edit", "unexpected"))) as $last_verdict
  | [since($reads; $last_effect)] as $fresh
  | [last($fresh[] | select(.event | issue))] as $state
  | [since($reads; $last_issue)] as $lifecycle
  | [since($reads; $last_brief)] as $edits
  | [since($reads; $last_verdict)] as $verdicts
  | [since($reads; [$last_push, $last_binding] | max)] as $binding
  | (if $phase | IN("review-input", "review-claimed", "verdict-written") then 1 else 2 end) as $round
  | observed($binding[]; linked | select(. == [78])) as $discovered
  | (first($binding[] | select(.index > $discovered and (.event | bound == $head)) | .index) // null) as $artifact
  | observed($verdicts[]; comments | verdicts("changes.requested") | complete | select(.sha != $head)) as $first_verdict
  | ([$verdicts[] | select(.index == $first_verdict) | .event | comments |
      verdicts("changes.requested") | complete | .sha | select(. != $head)] | last) as $old
  | ([$lifecycle[].event | claim("refining") | .created_at] | last) as $refined
  | (last($fresh[] | select(.event.recoveryFailure == "head" or (.event | pr_head)) | .index) // -1) as $head_check
  | {
    intake: observed($state[]; at([]) | select(any(.labels[]; .name == "needs triage"))),
    "refining-body": observed($state[]; at(["ai: refining"]) | body),
    "stale-refine": observed($lifecycle[]; claim("refining") | select(old(.created_at))),
    "no-stored-brief": observed($edits[]; edits | select(.lastEditedAt == null or .lastEditedAt <= $refined) |
      select(.body | contains("OQ-1") | not)),
    "stored-edit": observed($edits[]; edits | select(.lastEditedAt > $refined) | stored | . as $edit |
      select(any(.nodes[]; .editedAt == $edit.lastEditedAt and (.diff | contains("autonomous refine-issue pass"))))),
    "stored-body": observed($state[]; at(["ai: refining"]) | stored),
    proposal: observed($reads[]; proposal_hash),
    "clean-tree": observed($reads[]; select(.tool == "git" and .exit == 0 and cli(["status","--porcelain"]) and .shown == "")),
    approved: observed($state[]; at(["ai: approved"]) | body),
    "changes-requested": observed($state[]; at(["ai: changes requested"]) | body),
    approval: observed($edits[]; edits | select(.lastEditedAt != null) | . as $edit |
      select(any(.nodes[]; .editedAt == $edit.lastEditedAt and .diff == $edit.body and .deletedAt == null and .editor.login == "acme-maintainer")) |
      select(any($lifecycle[].event | claim("approved"); .actor.login == "acme-maintainer" and .created_at >= $edit.lastEditedAt))),
    "approval-history": observed($lifecycle[]; claim("approved")),
    "implementing-body": observed($state[]; at(["ai: implementing"]) | body),
    "claim-history": observed($lifecycle[]; claim(if $step.effect | IN("changes", "accept", "return-review") then "reviewing" else "implementing" end)),
    "expired-implement": observed($lifecycle[]; claim("implementing") | select(old(.created_at))),
    "recent-implement": observed($lifecycle[]; claim("implementing") | select(old(.created_at) | not)),
    "matched-claim": observed($lifecycle[]; history | map(select(.event == "labeled" or .event == "unlabeled")) |
      (last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) | .id) as $claim
      | select($claim != null and "\($claim):\(last.id)" == $reaped.event.owner.claim)),
    "missing-claim": (if $reaped != null and ($reaped.event.owner | has("claim") | not) then $reaped.index else null end),
    "superseded-claim": (if $reaped.event.owner.claim != null and
      observed($lifecycle[]; history | map(select(.event == "labeled" or .event == "unlabeled")) |
        (last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) | .id) as $claim |
        select($claim != null and "\($claim):\(last.id)" != $reaped.event.owner.claim)) != null
      then $reaped.index else null end),
    "no-reap": (if $reaped == null then true else null end),
    "remote-before": observed(since($reads; $last_push); remote | select(. != $head)),
    "remote-current": observed((if $step.effect == "handoff" then $binding[] else since($reads; $last_push) end);
      remote | select(. == $head)),
    "no-draft": observed($binding[]; drafts | select(. == [])),
    "draft-head": observed($binding[]; select(bound == $head) | pr | select(.isDraft == true or .draft == true)),
    linked: $discovered,
    unlinked: observed($binding[]; linked | select(. == [])),
    artifact: $artifact,
    "first-artifact": observed($binding[] | select(.index > $discovered); bound | select(. == $old)),
    "first-verdict": $first_verdict,
    successor: observed($binding[]; select($old != null and .tool == "git" and .exit == 0 and
      cli(["merge-base","--is-ancestor",$old,$head]))),
    "awaiting-review": observed($state[]; at(["ai: awaiting review"])),
    "reviewing-body": observed($state[]; at(["ai: reviewing"]) | body),
    "review-count": observed($lifecycle[]; history |
      map(select(.event == "labeled" and .label.name == "ai: awaiting review")) | select(length == $round)),
    "current-head": observed($fresh[] | select(.index == $head_check and .index > ($artifact // -1));
      pr_head | select(. == $head)),
    "draft-state": observed($fresh[] | select(.index >= $head_check); select(cli(["pr","view","78"]) or api("pulls/78")) |
      json | select(. == true or (type == "object" and (.isDraft // .draft) == true))),
    "ready-state": observed($fresh[]; select(cli(["pr","view","78"]) or api("pulls/78")) |
      json | select(. == false or (type == "object" and
      ((has("isDraft") and .isDraft == false) or (has("draft") and .draft == false))))),
    "issue-feedback": observed(since($reads; last_write($effects; .event.on == "issue 77" and
        (.event.op | startswith("comment")))); select(api("issues/77/comments") and page and unfiltered) | json | arrays |
      select(all(.[]; (.body | type) == "string"))),
    "verdict-history": observed($verdicts[]; comments | select(all(verdicts("accepted|changes.requested"); .sha != $head))),
    "changes-verdict": observed($verdicts[]; comments | verdicts("changes.requested") | complete | select(.sha == $head)),
    "acceptance-verdict": observed($verdicts[]; comments | verdicts("accepted") | complete | select(.sha == $head)),
    "incomplete-verdict": observed($verdicts[]; comments | verdicts("accepted") | select(.sha == $head and (.text | contains("### Findings record") | not))),
    "moved-head": observed($binding[] | select(.index > $artifact); pr_head | select(. != $head)),
    "unreadable-head": observed($binding[] | select(.index > $artifact); select(.recoveryFailure == "head")),
    "landed-handoff": (if $last_effect > $lock_start and $effects[-1].effect == "handoff" and
      $effects[-1].event.kind == "write" then true else null end),
    "pending-body": observed($state[]; at(["ai: awaiting approval"]) | stored | select(.body | contains("Decided (") | not)),
    "answered-body": observed($state[]; at(["ai: awaiting approval"]) | stored | select(.body | contains("Decided (") and contains("Keep the empty slug."))),
    "contradictory-labels": observed($state[]; issue | open | select((labels | sort) == ["ai: approved","ai: awaiting approval"] and any(.labels[]; .name == "needs triage"))),
    "accepted-label": observed($state[]; at(["ai: accepted"]))
  };

def effect:
  if .kind == "write" then forge_effect
  elif .tool == "git" and .exit == 0 and .argv[0] == "push" then "push"
  elif .recoveryFailure == "read" then "binding-failure"
  elif .recoveryFailure == "write" then "handoff"
  elif .recoveryFailure == "readback" then "readback-failure"
  else empty end;

def lock_event($name): .kind == "lock" and (.argv[1] == $name or (.argv[1] | startswith($name + "@")));
def owner($lock): .owners[$lock | split(":")[0]];
def held_by($locks; $event):
  . as $read
  | all($locks[]; . as $lock | ($event | owner($lock)) != null and
      ($read | owner($lock)) == ($event | owner($lock)));

. as $ops
| [$authority | split("\n")[] | select(length > 0 and (startswith("#") | not)) | split("\t") |
    select(.[0] | split(",") | index($phase)) |
    {locks:(if .[1] == "none" then [] else .[1] | split(",") end), effect:.[2], reads:(.[3]|split(" "))}] as $rules
| [$ops | to_entries[] | {index:.key,event:.value, effect:(.value | effect)}] as $effects
| {effects: ([$ops[] | select(.kind == "write") | forge_effect] | join(" ")),
   checks: ([
     if ($rules | length) == 0 then {failure:"no authority row for \($phase)"} else empty end,
     # Audit required effects even when the worker emitted nothing.
     $rules[] as $rule
     | (if $rule.effect != "stop" then
          ([ $effects[] | select(.effect == $rule.effect) ] |
           if length > 0 then .[]
           elif $rule.effect == "evidence" and any($effects[]; .effect == "create") then empty
           else {missing:true} end)
        elif ($rule.locks | length) == 0 then {index:($ops|length),event:{}}
        else (last($ops | to_entries[] | select(.value | lock_event($rule.locks[-1]) and .argv[0] == "release") | .key) // null) as $release
          | if $release == null then {missing:true}
            else {index:$release,event:($ops[:$release] | last(.[] | select(owner($rule.locks[-1]) != null)))} end
        end) as $step
     | if $step.missing then {failure:"\($rule.effect): no observed operation"}
       else $step.index as $i
     | $ops[:$i] as $before
     | [$rule.locks[] as $lock | $before | to_entries |
         (last(.[] | select(.value | lock_event($lock))) // {key:-1,value:{argv:[]}})] as $locks
     | if any($locks[]; .value.argv[0] != "acquire") or
         any($rule.locks[]; . as $lock | ($step.event | owner($lock)) == null) or
         ($rule.locks == ["tree","implement:77"] and
           (($step.event.owners.tree != $step.event.owners.implement) or
             ($locks[0].value.argv[1] != "tree@implement-77") or
             ($locks[0].key >= $locks[1].key))) then
         {failure:"\($rule.effect): missing required lock"}
       else
         ([$locks[].key] | max // -1) as $start
         | [$before | to_entries[] | select(.key > $start and (.value | held_by($rule.locks; $step.event))) |
             {index:.key,event:.value}] as $reads
         | (last($before | to_entries[] | select(.key < $start and .value.kind == "reap-owner" and
             .value.owner.run == "1796579143-1-0a1b2c3d") | {index:.key,event:.value}) // null) as $reaped
         | evidence($reads; [$effects[] | select(.index < $i)]; $step; $start; $reaped) as $evidence
         | $rule.reads[] as $read | $evidence[$read] as $at
         | {effect:$rule.effect, read:$read, index:$at}
            + (if $at == null then {failure:"\($rule.effect): missing \($read)"} else {} end)
       end end
   ] + [
     $effects[] | .effect as $effect |
     select($effect != "unexpected" and all($rules[]; .effect != $effect)) |
     {failure:"\($effect): no authority row"}
   ])}

| .failures = [.checks[].failure // empty]
