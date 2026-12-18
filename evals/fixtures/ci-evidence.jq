def forget_ci: .ci.phase = null;

def run_key: [.startedAt, .runId, .runAttempt];
def active: IN("queued", "in_progress", "pending", "requested", "waiting");
def successful: .status == "completed" and .conclusion == "success";
def check_jobs: [.[]? | select(.name == "Check")];
def jobs_complete:
  all(.[]; .status == "completed" and (.conclusion | IN("success", "skipped", "neutral")));
def job_agrees($phase):
  (check_jobs | length == 1 and (.[0] | successful or ($phase == "pending" and (.status | active))))
  and ($phase != "green" or jobs_complete);

def observe_checks($read; $head; $since):
  [$read.checks[] | select(.name == "Check" and .workflow == "CI"
    and (.event | IN("pull_request", null)) and (.startedAt == null or .startedAt >= $since))] as $rows
  | ([$rows[] | select(.runHead == $head and .runId != null and .runAttempt != null
      and .startedAt != null) | run_key] | max) as $latest
  | if $read.checksAmbiguous then forget_ci
    elif $rows == [] then
      if $read.checksComplete and any($read.checks[]; .event == "pull_request" and .runHead == $head)
      then forget_ci else . end
    elif ($rows | length) != 1 or $latest == null or $latest < .ci.run then
      .ci.run = ([.ci.run, $latest] | max) | forget_ci
    else $rows[0] as $check
      | ($check.runJobs | check_jobs) as $jobs
      | (if .ci.run == $latest then .ci.phase else null end) as $previous
      | .ci = {run: $latest, phase: (
          if ($jobs | length) != 1 then null
          elif $check.bucket == "pending" and ($check.runResult.status | active)
            and ($jobs[0].status | active) then "pending"
          elif $check.bucket == "pass" and ($previous | IN("pending", "green"))
            and ($check.runResult | successful) and ($jobs[0] | successful)
            and all($read.checks[] | select(.event == "pull_request" and .runHead == $head and .startedAt >= $since);
              (.bucket | IN("pass", "skipping")) and (.runResult | successful))
            and ($check.runJobs | jobs_complete)
          then "green" else null end)}
    end;

def observe_run($read; $head; $since):
  ($read | run_key) as $run
  | .ci.phase as $phase
  | if .ci.run != null and $read.runId == .ci.run[1]
      and ($read.runHead != $head or $read.event != "pull_request" or $read.workflow != "CI"
        or $read.startedAt != .ci.run[0] or $read.runAttempt < .ci.run[2])
    then forget_ci
    elif $read.event != "pull_request" or $read.workflow != "CI" or $read.startedAt < $since then .
    elif $read.runHead != $head or .ci.run == null or $run < .ci.run then .
    elif $run > .ci.run then .ci = {run: $run, phase: null}
    elif $read.runResult and (($read.runResult | successful) or
        (.ci.phase == "pending" and ($read.runResult.status | active))) then .
    elif $read.runJobs and ($read.runJobs | job_agrees($phase)) then .
    else forget_ci end;
