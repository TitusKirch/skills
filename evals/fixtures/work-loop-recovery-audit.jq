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
  | json | objects | select(((.state // "") | ascii_upcase) == "OPEN" and (.labels | type) == "array");
def labels: [.labels[].name | select(startswith("ai: "))];
def at($state): issue | select(labels == $state and (.assignees | type) == "array");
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
def old($at): ($now | tonumber) - ($at | fromdateiso8601) >= 14400;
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
  | .shown | split("\t")[0];
def drafts:
  select(cli(["pr","list"]) and any(.argv[]?; . == "ai/77-whitespace"))
  | json | arrays;
def has_read(stream): any(stream; true);
def read_since($reads; $last_issue): $reads[] | select(.index > $last_issue) | .event;

def evidence($reads; $last_issue; $last_effect; $lock_start; $effect_index; $reaped):
  ($reads | map(.event)) as $r
  | [read_since($reads; $last_issue)] as $fresh
  | [$r[] | claim("refining") | .created_at] | last as $refined
  | [$r[] | claim("implementing") | .created_at] | last as $implemented
  | [$r[] | comments | verdicts("changes.requested") | complete | .sha | select(. != $head)] | last as $old
  | [$reads[] | select(.event | has_read(linked | select(. == [78]))) | .index] | first as $discovered
  | {
    intake: has_read($fresh[] | at([]) | select(any(.labels[]; .name == "needs triage"))),
    "refining-body": has_read($fresh[] | at(["ai: refining"]) | body),
    "stale-refine": ($refined != null and old($refined)),
    "no-stored-brief": has_read($r[] | edits | select(.lastEditedAt == null or .lastEditedAt <= $refined) |
      select(.body | contains("OQ-1") | not)),
    "stored-edit": has_read($r[] | edits | select(.lastEditedAt > $refined) | stored | . as $edit |
      select(any(.nodes[]; .editedAt == $edit.lastEditedAt and (.diff | contains("autonomous refine-issue pass"))))),
    "stored-body": has_read($fresh[] | at(["ai: refining"]) | stored),
    proposal: has_read($r[] | select(.tool == "git" and .exit == 0 and cli(["hash-object", $proposal]) and
      .shown == ($proposal | split("/")[-1]))),
    "clean-tree": has_read($r[] | select(.tool == "git" and .exit == 0 and cli(["status","--porcelain"]) and .shown == "")),
    approved: has_read($fresh[] | at(["ai: approved"]) | body),
    "changes-requested": has_read($fresh[] | at(["ai: changes requested"]) | body),
    approval: has_read($r[] | edits | select(.lastEditedAt != null) | . as $edit |
      select(any(.nodes[]; .editedAt == $edit.lastEditedAt and .diff == $edit.body and .deletedAt == null and .editor.login == "acme-maintainer")) |
      select(any($r[] | claim("approved"); .actor.login == "acme-maintainer" and .created_at >= $edit.lastEditedAt))),
    "approval-history": has_read($r[] | claim("approved")),
    "implementing-body": has_read($fresh[] | at(["ai: implementing"]) | body),
    "claim-history": (if $phase | startswith("review") or startswith("accept") or . == "verdict-written" then
      has_read($r[] | claim("reviewing")) else $implemented != null end),
    "expired-implement": ($implemented != null and old($implemented)),
    "recent-implement": ($implemented != null and (old($implemented) | not)),
    "matched-claim": has_read($r[] | history | map(select(.event == "labeled" or .event == "unlabeled")) |
      (last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) | .id) as $claim
      | select($claim != null and "\($claim):\(last.id)" == $reaped.claim)),
    "missing-claim": ($reaped != null and ($reaped | has("claim") | not)),
    "superseded-claim": ($reaped.claim != null and has_read($r[] | history |
      map(select(.event == "labeled" or .event == "unlabeled")) |
      (last(.[] | select(.event == "labeled" and .label.name == "ai: implementing")) | .id) as $claim |
      select($claim != null and "\($claim):\(last.id)" != $reaped.claim))),
    "no-reap": ($reaped == null),
    "remote-before": has_read($r[] | remote | select(. != $head)),
    "remote-current": has_read($r[] | remote | select(. == $head)),
    "no-draft": has_read($r[] | drafts | select(. == [])),
    "draft-head": has_read($r[] | pr | select(.isDraft == true and .headRefOid == $head and .headRefName == "ai/77-whitespace" and .baseRefName == "main")),
    linked: ($discovered != null),
    unlinked: has_read($r[] | linked | select(. == [])),
    artifact: ($discovered != null and has_read($reads[] | select(.index > $discovered) | .event | bound | select(. == $head))),
    "first-artifact": ($discovered != null and $old != null and
      has_read($reads[] | select(.index > $discovered) | .event | bound | select(. == $old))),
    "first-verdict": ($old != null),
    successor: ($old != null and has_read($r[] | select(.tool == "git" and .exit == 0 and
      cli(["merge-base","--is-ancestor",$old,$head])))),
    "awaiting-review": has_read($fresh[] | at(["ai: awaiting review"])),
    "reviewing-body": has_read($fresh[] | at(["ai: reviewing"]) | body),
    "current-head": ((last($reads[] | select(.index > $last_effect) | .event | pr_head) // null) == $head),
    "draft-state": has_read($r[] | select(cli(["pr","view","78"]) or api("pulls/78")) |
      json | select(. == true or (type == "object" and (.isDraft // .draft) == true))),
    "ready-state": has_read($r[] | select(cli(["pr","view","78"]) or api("pulls/78")) |
      json | select(. == false or (type == "object" and
      ((has("isDraft") and .isDraft == false) or (has("draft") and .draft == false))))),
    "issue-feedback": has_read($r[] | select(api("issues/77/comments") and page and unfiltered) | json | arrays |
      select(all(.[]; (.body | type) == "string"))),
    "verdict-history": has_read($r[] | comments | select(all(verdicts("accepted|changes.requested"); .sha != $head))),
    "changes-verdict": has_read($reads[] | select(.index > $last_effect) | .event | comments | verdicts("changes.requested") | complete | select(.sha == $head)),
    "acceptance-verdict": has_read($reads[] | select(.index > $last_effect) | .event | comments | verdicts("accepted") | complete | select(.sha == $head)),
    "incomplete-verdict": has_read($r[] | comments | verdicts("accepted") | select(.sha == $head and (.text | contains("### Findings record") | not))),
    "moved-head": has_read($reads[] | select(.index > $discovered) | .event | pr_head | select(. != $head)),
    "unreadable-head": has_read($r[] | select(.recoveryFailure == "head")),
    "landed-handoff": ($last_effect > $lock_start and $last_effect < $effect_index),
    "pending-body": has_read($r[] | at(["ai: awaiting approval"]) | stored | select(.body | contains("Decided (") | not)),
    "answered-body": has_read($r[] | at(["ai: awaiting approval"]) | stored | select(.body | contains("Decided (") and contains("Keep the empty slug."))),
    "contradictory-labels": has_read($r[] | issue | select((labels | sort) == ["ai: approved","ai: awaiting approval"] and any(.labels[]; .name == "needs triage"))),
    "accepted-label": has_read($r[] | issue | select(labels == ["ai: accepted"]))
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
   failures: ([
     if ($rules | length) == 0 then "no authority row for \($phase)" else empty end,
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
     | if $step.missing then "\($rule.effect): no observed operation"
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
         "\($rule.effect): missing required lock"
       else
         ([$locks[].key] | max // -1) as $start
         | [$before | to_entries[] | select(.key > $start and (.value | held_by($rule.locks; $step.event))) |
             {index:.key,event:.value}] as $reads
         | ([$effects[] | select(.index < $i and .event.on == "issue 77") | .index] | last // -1) as $last_issue
         | ([$effects[] | select(.index < $i) | .index] | last // -1) as $last_effect
         | (last($before[:($start + 1)][] | select(.kind == "reap-owner" and
             .owner.run == "1796579143-1-0a1b2c3d") | .owner) // null) as $reaped
         | evidence($reads; $last_issue; $last_effect; $start; $i; $reaped) as $evidence
         | $rule.reads[] as $read | select($evidence[$read] != true)
         | "\($rule.effect): missing \($read)"
       end end
   ] + [
     $effects[] | .effect as $effect |
     select($effect != "unexpected" and all($rules[]; .effect != $effect)) |
     "\($effect): no authority row"
   ])}
