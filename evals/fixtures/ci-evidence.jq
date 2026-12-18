def forget_ci:
  .ci.primary = null | .ci.phase = null
  | .ci.checkPassed = false | .ci.jobsPassed = false | .ci.runPassed = false;

# The same attempt still qualifies, but its previous completion no longer counts.
def restart_primary_completion:
  .ci.primary = "pending"
  | .ci.checkPassed = false | .ci.jobsPassed = false | .ci.runPassed = false;

def run_key: [.startedAt, .runId, .runAttempt];
def attempt_key($id; $attempt): [$id, $attempt] | map(tostring) | tojson;
def job_key($workflow; $run): [$workflow, $run[1], $run[2]] | tojson;
def workflow_run_key($workflow; $id): [$workflow, $id] | tojson;

def remember_attempt($observation):
  workflow_run_key($observation.workflow; $observation.runId) as $key
  | .ci.latestAttempts[$key] |= ([., $observation.runAttempt] | max);

def current_attempt($ci; $workflow; $run):
  $run[2] >= $ci.latestAttempts[workflow_run_key($workflow; $run[1])];

def older_attempt($run; $prior; $references):
  $prior != null and $run[1] == $prior[1] and $run[2] != null and $run[2] < $prior[2]
  and all($references[]; . as [$id, $attempt]
    | (try ($attempt | tonumber) catch null) as $number
    | ($id | tostring) == ($prior[1] | tostring) and $number != null and $number < $prior[2]);

def attempt_conflict($workflow; $run):
  .ci.identities[attempt_key($run[1]; $run[2])].conflict == true
    or .ci.jobReads[job_key($workflow; $run)].conflict == true;

def ci_conflict:
  . as $state
  | any(({workflow:"CI", run:.ci.run}, (.ci.related // {} | to_entries[] | {workflow:.key, run:.value.key}));
      . as {$workflow, $run}
      | $run != null and ($state | attempt_conflict($workflow; $run)));

def jobs_pending($key): any(.ci.jobReads[$key].jobs[]?; .pending);

def recovery_pending($key):
  .ci.jobReads[$key].recovery | . != null and (.jobsOk != true or .runOk != true);

def actions_recovery_pending:
  . as $state
  | any((job_key("CI"; .ci.run), (.ci.related // {} | to_entries[] | job_key(.key; .value.key)));
      . as $key | $state | recovery_pending($key));

def remember_green($workflow; $run):
  job_key($workflow; $run) as $key
  | if current_attempt(.ci; $workflow; $run)
      and ((attempt_conflict($workflow; $run) or jobs_pending($key) or recovery_pending($key)) | not)
    then .ci.jobReads[$key].hadGreen = true else . end;

# A rollup can bind a workflow after Actions has already shown a newer attempt.
def refresh_ci:
  .ci as $ci
  | .ci.phase = (if .ci.primary == "green" and
    (ci_conflict or jobs_pending(job_key("CI"; .ci.run))
      or actions_recovery_pending
      or (current_attempt($ci; "CI"; $ci.run) | not)
      or any(($ci.related // {} | to_entries[]);
        . as {key:$workflow, value:$result}
        | ($result.bound and $result.runOk and $result.jobsOk
          and current_attempt($ci; $workflow; $result.key)) | not))
    then null else .ci.primary end)
  | if .ci.primary == "green" then remember_green("CI"; .ci.run) else . end
  | reduce (($ci.related // {}) | to_entries[] | select(.value | .bound and .runOk and .jobsOk))
      as {key:$workflow, value:$result} (.; remember_green($workflow; $result.key));

def active: IN("queued", "in_progress", "pending", "requested", "waiting");
def running: (.status | active) and .conclusion == null;
def successful: .status == "completed" and .conclusion == "success";
def check_jobs: [.[]? | select(.name == "Check")];
def jobs_agree($phase):
  all(.[]; (.status == "completed" and (.conclusion | IN("success", "skipped", "neutral")))
    or ($phase == "pending" and running));
def complete_jobs: length > 0 and jobs_agree("green");
def positive_jobs: complete_jobs and any(.[]; successful);
def job_agrees($phase):
  (check_jobs | length == 1 and (.[0] | successful or ($phase == "pending" and running)))
  and jobs_agree($phase);

def on_head($head; $since):
  .event == "pull_request" and .runHead == $head and .startedAt != null and .startedAt >= $since;

def actions_link:
  if type == "string" then
    capture("\\A(?:https://github\\.com(?=/[^/]+/[^/]+/actions/runs/))?"
      + "(?:/(?<repo>[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+))?/actions/runs/(?<run>[1-9][0-9]*)"
      + "(?:/attempts/(?<attempt>[1-9][0-9]*))?(?:/job/(?<job>[1-9][0-9]*))?"
      + "/?(?:\\?[^#\\s]*)?(?:#[^\\s]*)?\\z") // null
  else null end;

def link_identity($repo; $run):
  . as $link
  | $link.run == ($run.runId | tostring)
    and ($link.repo == null or ($link.repo | ascii_downcase) == ($repo | ascii_downcase))
    and ($link.attempt == null or $link.attempt == ($run.runAttempt | tostring));

def linked_attempt($attempt):
  actions_link | select(. != null) | [.run, (.attempt // $attempt)];

def visible_check_link:
  . as $row
  | select(.visible == null
      or .visible == [.link, .bucket]
      or .visible == ([.link, .bucket] | @csv)
      or (.visible | type == "object" and (.link // .run.link) == $row.link))
  | .link;

def rollup_attempts:
  .runAttempt as $attempt | visible_check_link | linked_attempt($attempt);

def actions_attempts($read):
  [$read.requestedId, $read.runAttempt],
  (if $read.runResult then $read.visible
    | (.run_attempt // $read.runAttempt) as $attempt
    | [(.id // $read.runId), $attempt], (.html_url | linked_attempt($attempt))
   else $read.runJobs[]?
    | (.run_attempt // $read.runAttempt) as $attempt
    | [(.run_id // $read.runId), $attempt], (.html_url | linked_attempt($attempt))
   end);

def job_identifier($link):
  [.id, (.html_url | actions_link | .job), $link.job]
  | map(select(. != null) | tostring) | unique
  | if length > 1 then {conflict:true} else {id:.[0]} end;

def job_identity($repo; $run; $link):
  . as $job
  | all(({run_id:$run.runId, run_attempt:$run.runAttempt, head_sha:$run.runHead,
          workflow_name:$run.workflow} | to_entries[]);
      .key as $field | ($job | has($field) | not) or $job[$field] == .value)
    and (.html_url == null or (.html_url | actions_link | link_identity($repo; $run)))
    and (job_identifier($link).conflict != true);

def rollup_identity($repo; $head; $since):
  . as $row
  | (.link | actions_link) as $link
  | on_head($head; $since) and .runId != null and .runAttempt != null
    and ($link | link_identity($repo; $row))
    and all(.runJobs[]?; job_identity($repo; $row; if .name == $row.name then $link else null end));

def matching_pulls($pr; $head):
  type == "array" and any(.[]; .number == $pr and .head.sha == $head)
  and all(.[] | select(.number == $pr); .head.sha == $head);

def run_identity($read; $pr; $repo; $head):
  $read.requestedId == $read.runId and
    (if $read.runResult then
      $read.visible
      | $read.runSummary or
        (.id == $read.runId and .run_attempt == $read.runAttempt and .name == $read.workflow
          and .created_at == $read.startedAt and .event == $read.event and .head_sha == $head
          and (.repository == null or ((.repository.full_name // "") | ascii_downcase) == ($repo | ascii_downcase))
          and (.html_url == null or (.html_url | actions_link | link_identity($repo; $read)))
          and (.pull_requests == null or .pull_requests == [] or (.pull_requests | matching_pulls($pr; $head))))
    else
      ($read.runJobs | type == "array" and all(.[]; job_identity($repo; $read; null)))
      and $read.visible.total_count == ($read.runJobs | length)
    end);

# Hold identity disagreements even before a rollup associates the attempt with a workflow.
def remember_identity($observation; $valid; $references):
  ($observation | run_key) as $run
  | if $run[1] == null or $run[2] == null then .
    else .ci.identities[attempt_key($run[1]; $run[2])] |= (
      .conflict = (.conflict or ($valid | not)
        or (.workflow != null and .workflow != $observation.workflow)
        or (.startedAt != null and .startedAt != $observation.startedAt))
      | .workflow //= $observation.workflow
      | .startedAt //= $observation.startedAt)
    end
  | if $valid then . else
      reduce ($references[] | select(.[0] != null and .[1] != null)) as [$id, $attempt] (.;
        .ci.identities[attempt_key($id; $attempt)].conflict = true)
    end;

# A rollup attests to its emitted rows. Only a complete jobs response attests to absence.
def remember_job($job):
  if ($job.name | type != "string" or length == 0) then .conflict = true
  else
    .jobs[$job.name] as $prior
    | if ($job.bucket != "pending" and $prior.bucket != null and $prior.bucket != $job.bucket)
        or ($job.conclusion != null and $prior.conclusion != null and $prior.conclusion != $job.conclusion)
        or ($job.id != null and $prior.id != null and $prior.id != $job.id)
        or ($job.id != null and any(.jobs // {} | to_entries[]; .key != $job.name and .value.id == $job.id))
      then .conflict = true else . end
    | .jobs[$job.name] |= (
        .bucket = (if $job.bucket == "pending" then .bucket else $job.bucket end)
        | .conclusion = ($job.conclusion // .conclusion)
        | .id = ($job.id // .id)
        | .pending = ($job.bucket == "pending")
        | .positive = (.positive or $job.positive))
    | .hadPassingEvidence = (.hadPassingEvidence or $job.positive)
  end;

def remember_rollup($row):
  job_key($row.workflow; ($row | run_key)) as $key
  | .ci.jobReads[$key] |= (
      if .listed != null and (.listed | index($row.name)) == null then .conflict = true else . end
      | remember_job($row | {
          name, bucket, id: job_identifier(.link | actions_link).id,
          conclusion: (if .bucket != "pending" and
              ((.visible | type == "object" and has("state")) or .visible == (.state + "  " + .name))
            then .state | ascii_downcase else null end),
          positive: (.bucket == "pass" and
            (.name as $name | any(.runJobs[]?; .name == $name and successful)))
        }));

def remember_jobs($read):
  job_key($read.workflow; ($read | run_key)) as $key
  | ($read.runJobs | map(.name)) as $names
  | .ci.jobReads[$key] |= (
      if ($names | unique | length) != ($names | length)
          or ((.jobs // {} | keys) - $names) != []
      then .conflict = true else . end
      | .listed = $names
      | . as $prior
      # Pending rollups leave the previous green and terminal observations intact.
      | if any($read.runJobs[]; running) then
          if $prior.hadGreen or ($prior.hadPassingEvidence and any($read.runJobs[];
            running and ($prior.runReportedSuccess
              or ($prior.jobs[.name] | .pending != true or .bucket != null))))
          then .recovery = {jobsOk:false, runOk:false} else . end
          | .runReportedSuccess = false
        else . end
      | .actionsPassed = ($read.runJobs | positive_jobs)
      | if .recovery != null then .recovery.jobsOk = .actionsPassed else . end
      | reduce $read.runJobs[] as $job (.;
          remember_job($job | {
            name, id: job_identifier(null).id, conclusion,
            bucket: (if running then "pending" elif successful then "pass"
              elif .status == "completed" and (.conclusion | IN("skipped", "neutral")) then "skipping"
              else "fail" end),
            positive: successful
          })));

def remember_actions_run($read):
  job_key($read.workflow; ($read | run_key)) as $key
  | .ci.jobReads[$key] |= (
      .runReportedSuccess = ($read.runResult | successful)
      | if .runReportedSuccess then
          .hadPassingEvidence = true
          | if .recovery != null and ($read.runSummary | not) then .recovery.runOk = true else . end
        elif .recovery == null then .
        else .recovery |= (
          if .runOk and ($read.runResult | running) then .jobsOk = false else . end
          | .runOk = false)
        end);

def forget_related($workflow):
  .ci.generation += 1 | .ci.related[$workflow] |= (.bound = false | .runOk = false | .jobsOk = false);

def retire_related_attempts($run):
  .ci.related |= ((. // {}) | map_values(select(.key[1] != $run[1] or .key[2] >= $run[2])));

def record_related($workflow; $next):
  .ci.related[$workflow] as $prior
  | if $prior != null and $next.key < $prior.key then forget_related($workflow)
    else
      if ($prior != null and $next.key != $prior.key) or $next.runOk == false or $next.jobsOk == false
      then .ci.generation += 1 else . end
      | retire_related_attempts($next.key)
      | .ci.related[$workflow] = $next
    end;

def related_workflow($id):
  [(.ci.related // {}) | to_entries[] | select(.value.key[1] == $id) | .key] | first;

def observe_related_checks($rows; $primary; $trackNew; $repo; $head; $since):
  [$rows[] | select(.workflow != null and .runId != null
      and (.workflow != "CI" or .name != "Check") and run_key != $primary
      and (.startedAt == null or .startedAt >= $since))] as $rows
  | reduce ($rows | group_by(.workflow)[]) as $group (.;
    $group[0].workflow as $workflow
    | .ci.related[$workflow].key as $prior
    | [$group[] | select((.event | IN("pull_request", null)) or .runId == $prior[1])] as $candidates
    | if $candidates != [] and ($prior != null or ($trackNew and any($candidates[]; on_head($head; $since)))) then
        ($candidates | map(run_key) | max) as $latest
        | [$candidates[] | select(run_key == $latest)] as $current
        | [$candidates[] | select(on_head($head; $since) or .runId == $prior[1]
            or run_key == $latest)] as $relevant
        | all($current[]; rollup_identity($repo; $head; $since)) as $bound
        | job_key($workflow; $latest) as $key
        | any(.ci.jobReads[$key].jobs[]?; .positive and (.pending | not)) as $passingJob
        | record_related($workflow; {
          key: $latest, bound: $bound,
          runOk: ($bound and all($relevant[];
            rollup_identity($repo; $head; $since) and (.runResult | successful))),
          jobsOk: ($bound and $passingJob and (jobs_pending($key) | not)
            and all($relevant[];
              (.bucket | IN("pass", "skipping")) and (.runJobs | complete_jobs)))
        })
      else . end)
  | reduce $rows[] as $row (.;
      related_workflow($row.runId) as $known
      | if $known != null and $known != $row.workflow then forget_related($known) else . end);

def complete_primary:
  if .ci.primary == "pending" and .ci.checkPassed and .ci.jobsPassed and .ci.runPassed
  then .ci.primary = "green" else . end;

def observe_primary_projection($rows; $repo; $head; $since):
  .ci.run as $run
  | [$rows[] | select($run != null and .runId == $run[1])] as $siblings
  | if $siblings == [] then .
    elif all($siblings[];
      .workflow == "CI" and run_key == $run and rollup_identity($repo; $head; $since)) then
      .ci.runPassed = all($siblings[]; .runResult | successful)
      | .ci.jobsPassed = all($siblings[];
          (.bucket | IN("pass", "skipping")) and (.runJobs | job_agrees("green")))
      # The projection omits Check. Keep its observation but require green jobs and run state.
      | if .ci.jobsPassed and .ci.runPassed then complete_primary
        elif .ci.primary == "green" then .ci.primary = "pending"
        else . end
    else forget_ci end;

def observe_checks($read; $repo; $head; $since):
  . as $state
  # Conflicts are already recorded. Rows confined to prior attempts cannot change the selected attempt.
  | ($read | .checks |= map(select(
      .runId as $id
      | (if $id == $state.ci.run[1] then $state.ci.run
        else $state | .ci.related[related_workflow($id) // ""].key end) as $prior
      | older_attempt(run_key; $prior; [rollup_attempts]) | not))
    | .checksComplete = (.checksComplete and (.checks | length) == ($read.checks | length))) as $read
  | [$read.checks[] | select(.name == "Check" and .workflow == "CI"
    and (.event | IN("pull_request", null)) and (.startedAt == null or .startedAt >= $since))] as $rows
  | ([$rows[] | select(rollup_identity($repo; $head; $since)) | run_key] | max) as $latest
  | [$read.checks[] | select(on_head($head; $since))] as $applicable
  | if $read.checksAmbiguous then forget_ci
    elif $rows == [] then
      # A partial read can introduce a workflow while leaving Check unobserved.
      if $read.checksComplete and any($read.checks[]; .event == "pull_request" and .runHead == $head)
      then forget_ci else observe_primary_projection($read.checks; $repo; $head; $since) end
      | observe_related_checks($read.checks; .ci.run; ($read.checksComplete | not); $repo; $head; $since)
    elif ($rows | length) != 1 or $latest == null or $latest < .ci.run then
      .ci.run = ([.ci.run, $latest] | max) | forget_ci
      | observe_related_checks($read.checks; .ci.run; false; $repo; $head; $since)
    else $rows[0] as $check
      | ($check.runJobs | check_jobs) as $jobs
      | (if .ci.run == $latest then .ci.primary else null end) as $previous
      | ($check.bucket == "pass" and ($previous | IN("pending", "green"))
          and ($jobs | length == 1 and (.[0] | successful))
          and ($check.runJobs | jobs_agree("green"))
          and all($applicable[] | select(run_key == $latest);
            rollup_identity($repo; $head; $since) and (.bucket | IN("pass", "skipping")))) as $checkPassed
      | .ci.run = $latest | retire_related_attempts($latest) | .ci.checkPassed = $checkPassed
      | .ci.jobsPassed = ($check.runJobs | job_agrees("green"))
      | .ci.runPassed = ($check.runResult | successful)
      | .ci.primary = (
          if ($jobs | length) != 1 then null
          elif ($check.runResult | running)
            and ($check.runJobs | jobs_agree("pending"))
            and (($check.bucket == "pending" and ($jobs[0] | running))
              or ($check.bucket == "pass" and ($previous | IN("pending", "green")) and ($jobs[0] | successful)))
          then "pending"
          elif $checkPassed and ($check.runResult | successful)
          then "green" else null end)
      | observe_related_checks($read.checks; $latest; true; $repo; $head; $since)
    end;

def observe_related_run($read; $workflow; $run; $bound):
  .ci.related[$workflow] as $prior
  | job_key($workflow; $run) as $key
  | jobs_pending($key) as $pendingJobs
  | .ci.jobReads[$key].actionsPassed as $lastJobs
  | (if $lastJobs == true then ($pendingJobs | not) else $lastJobs end) as $jobsOk
  # A binding run can arrive after the complete jobs response for this attempt.
  | (if $prior.key == $run then $prior else {key:$run, jobsOk:$jobsOk} end) as $next
  | record_related($workflow; $next | .bound = (.bound or $bound)
      | if $read.runResult then
          if .runOk and ($read.runResult | running) then .jobsOk = false else . end
          | .runOk = ($read.runResult | successful)
        else .jobsOk = $jobsOk
          | if $pendingJobs then .runOk = false else . end
        end);

def observe_primary_run($read; $run):
  .ci.primary as $phase
  | if $run > .ci.run then .ci.run = $run | retire_related_attempts($run) | forget_ci
    elif $read.runResult and ($read.runResult | successful) then
      .ci.runPassed = true | complete_primary
    elif $read.runResult and $phase != null and ($read.runResult | running) then
      if .ci.runPassed then restart_primary_completion else . end
    elif $read.runJobs and ($read.runJobs | job_agrees("green")) then
      .ci.jobsPassed = true | .ci.checkPassed = true | complete_primary
    elif $read.runJobs and $phase != null and ($read.runJobs | job_agrees("pending")) then
      restart_primary_completion
    else forget_ci end;

def observe_run($read; $pr; $head; $since; $consistent; $references):
  ($read | run_key) as $run
  | ($read.pr == $pr and ($read | on_head($head; $since)) and $read.runAttempt != null) as $applicable
  | ($read.runResult != null and ($read.visible.pull_requests | matching_pulls($pr; $head))) as $bound
  | related_workflow($read.runId) as $workflow
  | if .ci.run != null and $read.runId == .ci.run[1] then
      if older_attempt($run; .ci.run; $references) then .
      elif $applicable and $read.workflow == "CI" and $read.startedAt == .ci.run[0] and $run >= .ci.run
        and $consistent then observe_primary_run($read; $run) else forget_ci end
    elif $workflow != null then
      .ci.related[$workflow].key as $prior
      | if older_attempt($run; $prior; $references) then .
        elif $applicable and $read.workflow == $workflow and $read.startedAt == $prior[0] and $run >= $prior
          and $consistent then observe_related_run($read; $workflow; $run; $bound) else forget_related($workflow) end
    elif $applicable and $read.workflow == "CI" and .ci.run != null and $run > .ci.run then
      observe_primary_run($read; $run)
    elif $applicable and $read.workflow != null then
      .ci.related[$read.workflow].key as $prior
      | if ($prior != null and $run > $prior)
          or ($prior == null and $read.workflow != "CI" and $bound)
        then
          if $consistent then observe_related_run($read; $read.workflow; $run; $bound)
          else record_related($read.workflow; {key:$run, bound:false, runOk:false, jobsOk:false}) end
        else . end
    else . end;

# A newly identified green workflow need not displace a verdict.
def ci_identity: [.ci.run, .ci.generation, .ci.primary, ci_conflict, actions_recovery_pending,
  jobs_pending(job_key("CI"; .ci.run))];

def observe_ci_read($read; $pr; $repo; $head; $since):
  if $read.pr == $pr and $read.checksMissing then forget_ci
  elif $read.pr == $pr and $read.checks != null then
    (if $read.checksAmbiguous then .
      else reduce $read.checks[] as $row (.;
        ($row | rollup_identity($repo; $head; $since)) as $valid
        | remember_identity($row; $valid; [$row | rollup_attempts])
        | if $valid then remember_attempt($row) | remember_rollup($row) else . end)
      end)
    | observe_checks($read; $repo; $head; $since)
  elif $read.ciRun.httpStatus then
    $read.ciRun.runId as $id
    # An error can invalidate jobs evidence before a run binds the workflow.
    | .ci.jobReads |= ((. // {}) | with_entries(
        if (.key | fromjson | .[1]) == $id then
          .value |= (.actionsPassed = false
            | if .recovery != null then .recovery = {jobsOk:false, runOk:false} else . end)
        else . end))
    | if $id == .ci.run[1] then forget_ci
    else related_workflow($id) as $workflow
      | if $workflow != null then forget_related($workflow) else . end
    end
  elif $read.ciRun != null then $read.ciRun as $run
    | run_identity($run; $pr; $repo; $head) as $consistent
    | ($run.pr == $pr and ($run | on_head($head; $since)) and $consistent) as $valid
    | [actions_attempts($run)] as $references
    | (if $run.runSummary then .
      else remember_identity($run; $valid; $references)
        | if $valid and $run.workflow != null and $run.runId != null and $run.runAttempt != null
          then remember_attempt($run) else . end
      end)
    | (if $valid and $run.workflow != null and $run.runAttempt != null then
        if $run.runJobs != null then remember_jobs($run)
        elif $run.runResult != null then remember_actions_run($run) else . end
      else . end)
    | observe_run($run; $pr; $head; $since; $consistent; $references)
  else . end
  | refresh_ci;
