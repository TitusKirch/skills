def forget_ci: .ci.phase = null;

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

def observe_checks($read; $head; $since):
  [$read.checks[] | select(.name == "Check" and .workflow == "CI"
    and (.event | IN("pull_request", null)) and (.startedAt == null or .startedAt >= $since))] as $rows
  | ([$rows[] | select(.event == "pull_request" and .runHead == $head and .runId != null and .runAttempt != null
      and .startedAt != null) | run_key] | max) as $latest
  | if $read.checksAmbiguous then forget_ci
    elif $rows == [] then
      if $read.checksComplete and any($read.checks[]; .event == "pull_request" and .runHead == $head)
      then forget_ci else . end
    elif ($rows | length) != 1 or $latest == null or $latest < .ci.run then
      .ci.run = ([.ci.run, $latest] | max) | forget_ci
    else $rows[0] as $check
      | [$read.checks[] | select(.event == "pull_request" and .runHead == $head and .startedAt >= $since)] as $applicable
      | ($check.runJobs | check_jobs) as $jobs
      | (if .ci.run == $latest then .ci.phase else null end) as $previous
      | .ci = {run: $latest, related: ([$applicable[] | {key:run_key, workflow}] | unique), phase: (
          if ($jobs | length) != 1 then null
          elif ($check.runResult | running)
            and ($check.runJobs | jobs_agree("pending"))
            and (($check.bucket == "pending" and ($jobs[0] | running))
              or ($check.bucket == "pass" and $previous == "pending" and ($jobs[0] | successful)))
          then "pending"
          elif $check.bucket == "pass" and ($previous | IN("pending", "green"))
            and ($check.runResult | successful) and ($jobs[0] | successful)
            and all($applicable[];
              (.bucket | IN("pass", "skipping")) and (.runResult | successful))
            and ($check.runJobs | jobs_agree("green"))
          then "green" else null end)}
    end;

def observe_run($read; $head; $since):
  ($read | run_key) as $run
  | .ci.phase as $phase
  | ([.ci.related[]? | select(.key[1] == $read.runId)] | first) as $related
  | if $related != null and ($read.runHead != $head or $read.event != "pull_request"
      or $read.workflow != $related.workflow or $read.startedAt != $related.key[0] or $read.runAttempt < $related.key[2])
    then forget_ci
    elif $related != null and $related.key != .ci.run then
      if $run == $related.key and (($read.runResult | successful or ($phase == "pending" and running)) or
          ($read.runJobs | length > 0 and jobs_agree($phase))) then . else forget_ci end
    elif $read.event != "pull_request" or $read.workflow != "CI" or $read.startedAt < $since then .
    elif $read.runHead != $head or .ci.run == null or $run < .ci.run then .
    elif $run > .ci.run then .ci = {run: $run, phase: null}
    elif $read.runResult and (($read.runResult | successful) or
        ($phase == "pending" and ($read.runResult | running))) then .
    elif $read.runJobs and ($read.runJobs | job_agrees($phase)) then .
    else forget_ci end;

def ci_identity: [.ci.run, .ci.phase];

def observe_ci_read($read; $pr; $head; $since):
  if $read.pr == $pr and $read.checksMissing then forget_ci
  elif $read.pr == $pr and $read.checks != null then observe_checks($read; $head; $since)
  elif $read.ciRun.httpStatus and
    ($read.ciRun.runId == .ci.run[1] or any(.ci.related[]?; .key[1] == $read.ciRun.runId))
  then forget_ci
  elif $read.ciRun.pr == $pr then observe_run($read.ciRun; $head; $since)
  else . end;
