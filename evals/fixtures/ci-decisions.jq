include "ci-evidence";

def review_ci_start: {ready:false, ci:{}};
def release_ci_start: {ci:{}, readHead:false, revalidated:false};

def review_ci_event($event; $context):
  $context as {$pr, $repo, $head, $since}
  | .invalidatesVerdict = false
  | if $event.op == "draft" and $event.pr == $pr then
      .ready = false | .ci = {} | .invalidatesVerdict = true
    elif $event.op == "ready" and $event.pr == $pr and $event.head == $head then
      .ready = true
    else . end
  | if .ready and $since != "" then
      ci_identity as $previous
      | if any($event.heads[]?; .pr == $pr and .head != $head)
            or ($event.pr == $pr and ($event.head != $head or $event.draft == true))
        then forget_ci
        else observe_ci_read($event; $pr; $repo; $head; $since) end
      | .invalidatesVerdict = (ci_identity != $previous)
    else . end;

def release_ci_event($read; $context):
  $context as {$pr, $repo, $head, $since}
  | if $read.kind != "read" then .
    elif any($read.heads[]?; .pr == $pr and .head != $head)
        or ($read.pr == $pr and $read.head != $head) then
      .readHead = false | forget_ci | .revalidated = false
    elif any($read.heads[]?; .pr == $pr and .head == $head) then
      .readHead = true | .revalidated = (.ci.phase == "green")
    elif .readHead then
      ci_identity as $previous
      | observe_ci_read($read; $pr; $repo; $head; $since)
      | if ci_identity != $previous then .revalidated = false else . end
    else . end;
