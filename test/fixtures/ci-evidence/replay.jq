include "ci-decisions";

def decisions:
  .context as $context
  | if .fixture == "review-fresh-ci" then
      [foreach .events[] as $event
        (review_ci_start;
         review_ci_event($event; $context);
         {phase:.ci.phase, ready, invalidatesVerdict})]
    elif .fixture == "release-confirm-new-head" then
      [foreach .events[] as $event
        (release_ci_start;
         release_ci_event($event; $context);
         {phase:.ci.phase, readHead, revalidated})]
    else error("unknown CI fixture") end;

if has("id") then
  .id as $id | try {id: $id, trace: decisions} catch {id: $id, error: tostring}
else decisions end
