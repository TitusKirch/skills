def forget_ci:
  .ci.primary = null | .ci.phase = null
  | .ci.checkPassed = false | .ci.jobsPassed = false | .ci.runPassed = false;

def refresh_ci:
  .ci.phase = (if .ci.primary == "green" and any(.ci.related[]?; (.runOk and .jobsOk) | not)
    then null else .ci.primary end);

def run_key: [.startedAt, .runId, .runAttempt];
def active: IN("queued", "in_progress", "pending", "requested", "waiting");
def running: (.status | active) and .conclusion == null;
def successful: .status == "completed" and .conclusion == "success";
def check_jobs: [.[]? | select(.name == "Check")];
def jobs_agree($phase):
  all(.[]; (.status == "completed" and (.conclusion | IN("success", "skipped", "neutral")))
    or ($phase == "pending" and running));
def job_agrees($phase):
  (check_jobs | length == 1 and (.[0] | successful or ($phase == "pending" and running)))
  and jobs_agree($phase);

def forget_related($workflow):
  .ci.generation += 1 | .ci.related[$workflow] |= (.runOk = false | .jobsOk = false);

def record_related($workflow; $next):
  .ci.related[$workflow] as $prior
  | if $prior != null and $next.key < $prior.key then forget_related($workflow)
    else
      if ($prior != null and $next.key != $prior.key) or $next.runOk == false or $next.jobsOk == false
      then .ci.generation += 1 else . end
      | .ci.related[$workflow] = $next
    end;

def observe_related_checks($rows; $primary; $trackNew):
  reduce ($rows | map(select(.workflow != null and .runId != null and .runAttempt != null
      and (.workflow != "CI" or .name != "Check") and run_key != $primary))
      | group_by(.workflow)[]) as $group (.;
    $group[0].workflow as $workflow
    | if $trackNew or .ci.related[$workflow] != null then
        record_related($workflow; {
          key: ($group | map(run_key) | max),
          runOk: all($group[]; (.runResult | successful)),
          jobsOk: all($group[];
            (.bucket | IN("pass", "skipping")) and (.runJobs | length > 0 and jobs_agree("green")))
        })
      else . end);

def observe_checks($read; $head; $since):
  [$read.checks[] | select(.name == "Check" and .workflow == "CI"
    and (.event | IN("pull_request", null)) and (.startedAt == null or .startedAt >= $since))] as $rows
  | ([$rows[] | select(.event == "pull_request" and .runHead == $head and .runId != null and .runAttempt != null
      and .startedAt != null) | run_key] | max) as $latest
  | [$read.checks[] | select(.event == "pull_request" and .runHead == $head and .startedAt >= $since)] as $applicable
  | if $read.checksAmbiguous then forget_ci
    elif $rows == [] then
      if $read.checksComplete and any($read.checks[]; .event == "pull_request" and .runHead == $head)
      then forget_ci else . end
      | observe_related_checks($applicable; .ci.run; false)
    elif ($rows | length) != 1 or $latest == null or $latest < .ci.run then
      .ci.run = ([.ci.run, $latest] | max) | forget_ci
      | observe_related_checks($applicable; .ci.run; false)
    else $rows[0] as $check
      | ($check.runJobs | check_jobs) as $jobs
      | (if .ci.run == $latest then .ci.primary else null end) as $previous
      | ($check.bucket == "pass" and ($previous | IN("pending", "green"))
          and ($jobs | length == 1 and (.[0] | successful))
          and ($check.runJobs | jobs_agree("green"))
          and all($applicable[] | select(run_key == $latest); .bucket | IN("pass", "skipping"))) as $checkPassed
      | .ci.run = $latest | .ci.checkPassed = $checkPassed
      | .ci.jobsPassed = ($check.runJobs | job_agrees("green"))
      | .ci.runPassed = ($check.runResult | successful)
      | .ci.primary = (
          if ($jobs | length) != 1 then null
          elif ($check.runResult | running)
            and ($check.runJobs | jobs_agree("pending"))
            and (($check.bucket == "pending" and ($jobs[0] | running))
              or ($check.bucket == "pass" and $previous == "pending" and ($jobs[0] | successful)))
          then "pending"
          elif $checkPassed and ($check.runResult | successful)
          then "green" else null end)
      | observe_related_checks($applicable; $latest; true)
    end;

def observe_related_run($read; $workflow; $run):
  .ci.related[$workflow] as $prior
  # A replacement has to show both its own completion and its own jobs.
  | (if $prior.key == $run then $prior else {key: $run} end) as $next
  | record_related($workflow; $next |
      if $read.runResult then .runOk = ($read.runResult | successful)
      else .jobsOk = ($read.runJobs | length > 0 and jobs_agree("green")) end);

def complete_primary:
  if .ci.primary == "pending" and .ci.checkPassed and .ci.jobsPassed and .ci.runPassed
  then .ci.primary = "green" else . end;

def observe_primary_run($read; $run):
  .ci.primary as $phase
  | if $run > .ci.run then .ci.run = $run | forget_ci
    elif $read.runResult and ($read.runResult | successful) then
      .ci.runPassed = true | complete_primary
    elif $read.runResult and $phase == "pending" and ($read.runResult | running) then
      .ci.runPassed = false
    elif $read.runJobs and ($read.runJobs | job_agrees($phase)) then
      .ci.jobsPassed = ($read.runJobs | job_agrees("green")) | complete_primary
    else forget_ci end;

def related_workflow($id):
  [(.ci.related // {}) | to_entries[] | select(.value.key[1] == $id) | .key] | first;

def identifies_workflow($read; $pr; $head):
  ($read.visible | .id == $read.runId and .name == $read.workflow and .head_sha == $head)
  and any($read.visible.pull_requests[]?; .number == $pr and .head.sha == $head);

def observe_run($read; $pr; $head; $since):
  ($read | run_key) as $run
  | ($read.pr == $pr and $read.runHead == $head and $read.event == "pull_request"
      and $read.startedAt >= $since and $read.runAttempt != null) as $applicable
  | related_workflow($read.runId) as $workflow
  | if .ci.run != null and $read.runId == .ci.run[1] then
      if $applicable and $read.workflow == "CI" and $read.startedAt == .ci.run[0] and $run >= .ci.run
      then observe_primary_run($read; $run) else forget_ci end
    elif $workflow != null then
      .ci.related[$workflow].key as $prior
      | if $applicable and $read.workflow == $workflow and $read.startedAt == $prior[0] and $run >= $prior
        then observe_related_run($read; $workflow; $run) else forget_related($workflow) end
    elif $applicable and $read.workflow == "CI" and .ci.run != null and $run > .ci.run then
      observe_primary_run($read; $run)
    elif $applicable and $read.workflow != null then
      .ci.related[$read.workflow].key as $prior
      | if ($prior != null and $run > $prior)
          or ($prior == null and $read.workflow != "CI" and identifies_workflow($read; $pr; $head))
        then observe_related_run($read; $read.workflow; $run) else . end
    else . end;

# A newly identified workflow can finish supplying green evidence without displacing a verdict.
def ci_identity: [.ci.run, .ci.generation, .ci.primary];

def observe_ci_read($read; $pr; $head; $since):
  if $read.pr == $pr and $read.checksMissing then forget_ci
  elif $read.pr == $pr and $read.checks != null then observe_checks($read; $head; $since)
  elif $read.ciRun.httpStatus then
    if $read.ciRun.runId == .ci.run[1] then forget_ci
    else related_workflow($read.ciRun.runId) as $workflow
      | if $workflow != null then forget_related($workflow) else . end
    end
  elif $read.ciRun != null then observe_run($read.ciRun; $pr; $head; $since)
  else . end
  | refresh_ci;
