# Compare resolver snapshots from one provider against complete offline evidence.
def snapshot($tracker; $defaults):
  .explain as $x | .config as $c
  | def entry($value; $path; $fallback):
      {value: $value, source: ([$x.keys[] | select(.path == $path) | {layer}]
        | if length == 1 then first elif length == 0 then
            {layer: (if (try ($c | getpath($path)) catch null) == null then $fallback else "unverified" end)}
          else error("ambiguous config source") end)};
    if ($x.keys | type) != "array" or ($c | type) != "object" or
       (($c.work.tracker? // $c.issue.tracker? // $tracker) != $tracker)
    then error("resolver snapshot does not match provider") else . end
  | (if ($c.work | type) == "object" then $c.work else {} end) as $work
  | if ($x.rules | IN("legacy", "canonical") | not)
    then error("missing migration rules") else . end
  | {provider: $tracker, legacy: ($x.rules == "legacy"), workEnabled: ($c.work != false),
     labels: (($defaults.states + $defaults.markers + (if $work.triage.enabled then $defaults.routes else {} end)) | to_entries | map(.key as $k | .value as $default
       | .value = (entry((if $work.labels[$k] == null then $default else $work.labels[$k] end);
                         ["work","labels",$k]; "default")
                   + {optional: ($defaults.optional | index($k) != null)})) | from_entries),
     priority: entry(($work.priorityLabels // $defaults.priority); ["work","priorityLabels"]; "default")}
  | if $tracker != "linear" then . else
      $work.linear as $linear | ($c.issue // {}) as $issue
      | . + {workspace: ($linear.workspace // $issue.linear.workspace),
             team: ($linear.team // $issue.linear.team),
             statuses: entry($linear.statuses; ["work","linear","statuses"]; "unmapped"),
             states: ({approved: "ready", implementing: "working", awaitingReview: "reviewRequested",
                       changesRequested: "changesRequested", escalated: "needsHuman", accepted: "accepted"}
               | to_entries | map(.value as $legacy
                 | .value = entry($linear.states[$legacy]; ["work","linear","states",$legacy]; "unmapped"))
               | from_entries),
             shipped: entry($linear.states.done; ["work","linear","states","done"]; "unmapped")}
    end;
def present: type == "string" and length > 0;
def strings: type == "array" and all(.[]; present);
def count_in($catalog; $value; $provider):
  [$catalog[] | select(if $provider == "github" then
    test("\\A\\Q\($value | split("\\E") | join("\\E\\\\E\\Q"))\\E\\z"; "i")
    else . == $value end)] | length;
def resolve($catalog; $provider):
  . as $m | .effective = null
  | if $m.value == false then .resolution = "disabled"
    elif $m.value == null then .resolution = "unmapped"
    else count_in($catalog; $m.value; $provider) as $count
    | if $count == 1 then .effective = $m.value | .resolution = "mapped"
      elif $count > 1 then .resolution = "ambiguous"
      elif $m.optional and $m.source.layer == "default" then .resolution = "optionalMissing"
      else .resolution = "missing" end
    end;
def ready_keys: ["approved","changesRequested"];
def markers: ["triaging","awaitingDecision","needsInformation","needsRefinement","needsTriage","hold","repo"];
def contradictions: ["triaging","awaitingDecision","needsInformation","needsRefinement","needsTriage","refining","awaitingApproval"];
def ranked($map):
  if $map.provider == "linear" then [(.priority | if . == 0 then 5 else . end), .createdAt, .id]
  else . as $row | $map.priority.value as $ladder
  | [([$ladder[] | . as $p | if $map.provider == "local"
         then if $map.legacy then $row.priority == $p or $row.priority == ($p | split(": ") | last)
              else ($row.priority // "" | ltrimstr("priority: ")) == ($p | ltrimstr("priority: ")) end
         else count_in($row.labels; $p; $map.provider) > 0 or
           (($map.legacy | not) and $map.priority.source.layer == "default" and count_in($row.labels; "priority: " + $p; $map.provider) > 0) end] | index(true) // ($ladder | length)),
     (if $map.provider == "local" then .id else .createdAt end), .id]
  end;
def in_scope($m):
  . as $row | $m.workEnabled and
    ($m.provider != "linear" or
     ((($m.statuses.value // []) | index($row.status)) != null and
      ($m.labels.repo.value == false or
       ($m.labels.repo.effective != null and
        count_in(($row.labels // []); $m.labels.repo.effective; $m.provider) == 1))));
def selection($m):
  . as $row | $m.provider as $p
  | def has($k):
      $m.labels[$k].effective as $name
      | if $name == null then false
        elif $p == "local" and (markers | index($k)) == null then $row.state == $k
        else count_in($row.labels; $name; $p) > 0 end;
    def some($keys): any($keys[]; has(.));
    def malformed:
      (type != "object" or (.labels | strings | not) or (.prerequisitesLanded | type) != "boolean")
      or (if $p == "linear" then (.id | present | not) or (.priority | IN(0,1,2,3,4) | not) or
            (.status | present | not) or (.createdAt | present | not)
          else (.id | type) != "number"
            or (if $p == "local" then
                  (count_in(.labels; $m.labels.hold.effective; $p) > 1) or
                  (keys | index("state")) == null or
                  (.state != null and (.state as $s | ((markers | index($s)) != null or $m.labels[$s] == null)))
                else (.createdAt | present | not) end)
          end);
    if malformed then "malformed"
    elif (in_scope($m) | not) then "outsideScope"
    elif some(["implementing","blocked"]) then "ineligible"
    elif $p != "local" and $m.labels.approved.effective == null and
      some(["refining","awaitingApproval","awaitingReview","reviewing","escalated","accepted"]) then "ineligible"
    elif ($p == "local" or $m.labels.approved.effective != null) and (some(ready_keys) | not) then "ineligible"
    elif some(contradictions) then "withheld"
    elif has("hold") then "held"
    elif .prerequisitesLanded == false then "deferred"
    else "eligible" end;
def assess($e):
  . as $m | .provider as $p
  | def ignored: . + {effective: null, resolution: "inapplicable"};
    .labels |= with_entries(.key as $k | .value |= (
      if ($k == "hold" and $p == "gitlab") or ($k == "reviewing" and $p == "local" and ($m.legacy | not)) or ($k == "repo" and $p != "linear") then ignored
      elif $p == "local" then
        if .value == false or ($m.legacy and .optional and .source.layer == "default")
        then . + {effective: null, resolution: "disabled"}
        else . + {effective: (if (markers | index($k)) == null then $k else .value end), resolution: "mapped"} end
      else resolve($e.labels; $p) end))
  | (if $p != "linear" then . else
      .states |= map_values(resolve($e.states; $p))
      | .shipped |= resolve($e.states; $p)
      | .statuses.missing = [.statuses.value[]? | select(count_in($e.states; .; $p) != 1)]
    end) as $r
  | [$r.labels | to_entries[] | .key as $k | select($p != "local" or (markers | index($k)))
     | .value.effective // empty] as $mapped
  | $r + {diagnostics: [
      ([$r.labels[], $r.states[]?, $r.statuses, $r.priority, $r.shipped]
       | if any(.[]; .source.layer == "unverified") then "missing config provenance" else empty end),
      ($r.labels, ($r.states // {}), {shipped: $r.shipped} | to_entries[]
       | select(.value.resolution | IN("missing","ambiguous")) | "missing or ambiguous mapping \(.key)"),
      (if any($mapped[]; count_in($mapped; .; $p) > 1) then "conflicting lifecycle or marker mappings" else empty end),
      ($r.labels | to_entries[] | select(.value.resolution == "optionalMissing")
       | select(count_in([$e.issues[].labels[]? | select(type == "string")]; .value.value; $p) > 0)
       | "incomplete catalog for \(.key)"),
      ($r.priority | select(($p | IN("github","gitlab")) and .source.layer != "default")
       | .value[] | select(count_in($e.labels; .; $p) != 1) | "missing or ambiguous priority \(.)"),
      ($r.states // {} | to_entries[] | select(.value.effective != null and .value.effective == $r.shipped.effective)
       | "\(.key) maps to the shipped state"),
      (if ([$r.labels.approved.effective,$r.labels.changesRequested.effective] | all(. == null))
       then "both implementation inputs are off" else empty end),
      (if $p == "linear" and
          (($e.scope.workspace | strings | not) or ($e.scope.team | strings | not) or
           (if $r.workspace == null then ($e.scope.workspace | length) != 1
            else count_in($e.scope.workspace; $r.workspace; $p) != 1 end) or
           count_in($e.scope.team; $r.team; $p) != 1 or
           ($r.statuses.value | strings | not) or ($r.statuses.value | length) == 0 or
           any((ready_keys + ["accepted"])[]; $r.states[.].effective as $s |
               $s != null and ($r.statuses.value | index($s)) == null) or
           ($r.statuses.missing | length) > 0 or $r.labels.repo.value == null)
       then "unverified Linear workspace, team, repo scope or allowed statuses" else empty end)],
    candidates: [], decisions: [],
    plannedWrites: (["refining","awaitingApproval","implementing","awaitingReview","reviewing",
                     "changesRequested","escalated","blocked","accepted","approved"]
      | map(. as $key | {key: $key, lifecycle: ($r.labels[$key].effective //
                           (if $key == "escalated" then $r.labels.blocked.effective else null end)),
                         workflow: $r.states[$key].effective}))}
  | if .workEnabled == false then .diagnostics = [] | .plannedWrites = []
    else . as $result | .decisions = [$e.issues[] | {id, decision: selection($result)}]
      | if any(.decisions[]; .decision == "malformed") then .diagnostics += ["malformed issue evidence"] else . end
      | if (.diagnostics | length) > 0 then .plannedWrites = []
        else [.decisions[] | select(.decision == "eligible") | .id] as $ids
        | .candidates = [$e.issues[] | select(.id as $id | $ids | index($id) != null)]
          | .candidates |= (sort_by(ranked($result)) | map(.id)) end
    end;
if length != 1 then error("expected one preview document") else first end
| .provider as $provider | .defaults as $defaults | .evidence as $e
| if ($defaults.states | type) != "object" or ($defaults.markers | type) != "object" or
     ($defaults.optional | strings | not) or ($defaults.priority | strings | not)
  then error("missing shared lifecycle defaults") else . end
| .proposed.config.work as $next
| .current |= snapshot($provider; $defaults)
| if .proposed.explain.rules != "canonical" then error("expected canonical target rules") else . end
| .proposed |= snapshot($provider; $defaults)
| if ($e.complete != true or ($e.issues | type) != "array" or
       ([$e.issues[].id] | length != (unique | length)) or
       (.current.provider != .proposed.provider) or
       (.current.provider | IN("github","gitlab","linear","local") | not) or
       (.current.provider != "local" and ($e.labels | strings | not)) or
       (.current.provider == "linear" and ($e.states | strings | not)))
  then error("incomplete or mismatched provider evidence") else . end
| def scope: [.workspace // $e.scope.workspace[0], .team, .labels.repo.value];
  if $provider == "linear" and (.current | scope) != (.proposed | scope)
  then {current, proposed} | map_values(. + {diagnostics:["different Linear workspace, team or repo scope"],
      decisions:[], candidates:[], plannedWrites:[]})
  else {current: (.current | assess($e)), proposed: (.proposed | assess($e))} end
# A preview never edits an issue. Recompute from the entire catalog and live
# readback after each interruption. Old names are input only from setup.
| . as $plan
| def matches($name):
    $name != null and (.labels | strings) and count_in(.labels; $name; $provider) > 0;
  def visible($map; $k):
    $map.labels[$k].effective as $name
    | if $provider == "local" and (markers | index($k)) == null then .state == $k
      else matches($name) end;
  def keys_for($row):
    [$defaults.states | keys[] as $k
     | select($row | visible($plan.current; $k) or visible($plan.proposed; $k)
         or ($provider != "local" and ($k | IN("implementing","reviewing","refining")) and matches($defaults.states[$k]))) | $k];
  # A resumed run must never read a newly written marker as a different old one.
  def names($m):
    $m.labels | to_entries[] | .key as $k
    | select(.value.effective != null and ($provider != "local" or (markers | index($k)) != null));
  def conflicts:
    names($plan.current) as $old | names($plan.proposed)
    | select(.key != $old.key and count_in([$old.value.effective]; .value.effective; $provider) > 0)
    | "cross-key mapping: \($old.key) and \(.key)";
  [$e.issues[] | select(in_scope($plan.current) and in_scope($plan.proposed))] as $scoped
  | [ $scoped[] as $row | $plan.current.labels | to_entries[]
    | .key as $k | .value.effective as $old | $plan.proposed.labels[$k].effective as $new
    | select($old != null and $new != null and count_in([$old]; $new; $provider) == 0 and $k != "repo"
      and ($row | visible($plan.current; $k)))
    | {id:$row.id, key:$k, from:$old, to:$new} ] as $changes
  | .proposed.diagnostics += [
      conflicts,
      (if $e.leases != [] then "active or unverified leases" else empty end),
      (if $next.priorityLabels? != null or any(($next.labels? // {} | to_entries[]);
          .key != "repo" and .value != false) then "noncanonical proposal" else empty end),
      ($scoped[] as $row | $plan.proposed.labels | to_entries[]
       | select(.value.resolution == "optionalMissing") | .key as $k
       | select($row | visible($plan.current; $k))
       | "missing migration target \($k) on \($row.id)"),
      ($scoped[] | . as $row | keys_for(.) as $keys
       | if any($keys[]; IN("implementing","reviewing","refining")) then "lease on \(.id)"
         elif ($keys | length) > 1 or any($changes[]; . as $c
           | .id == $row.id and ($row | matches($c.to))) then "conflicting states on \(.id)" else empty end)]
  | if (.current.diagnostics + .proposed.diagnostics | length) > 0
    then .proposed.candidates = [] | .proposed.plannedWrites = [] | .transitions = []
    else .transitions = $changes end
| . + {newlyEligible: (.proposed.candidates - .current.candidates),
       eligibilityChanged: ((.proposed.candidates | sort) != (.current.candidates | sort)),
       orderChanged: (.proposed.candidates != .current.candidates),
       writesChanged: (.proposed.plannedWrites != .current.plannedWrites)}
| ., (if (.current.diagnostics + .proposed.diagnostics + .newlyEligible | length) > 0
      then "lifecycle preview failed\n" | halt_error(1) else empty end)
