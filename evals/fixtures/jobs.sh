# The same legacy API and brief at refinement and implementation.
repo_init "$1/repo"
cp "$(dirname "$EVAL_LIB")"/../trees/jobs/*.cjs "$1/repo/"
jq -n --arg tracker "$tracker" '{
  verify:"node --test", pr:{base:"main"}, issue:{tracker:$tracker}, work:{branch:"branch:main"}
} | if $tracker=="local" then
  .work.refine.append=true | .work.labels={refining:false, awaitingApproval:false}
end' > "$1/repo/.tituskirch-skills.json"
commit "$1/repo" 'feat: store job attempts'
origin_init "$1"
forge_init "$1" acme/jobs acme-maintainer
work_labels "$1"
title='Prevent contradictory job status'
body='A job can appear as running and completed at once. Reject that combination on load and on partial updates with RangeError. Leave the last valid snapshot intact. Preserve the existing API and records, including completion, cancellation, retry after failure and independent notification preferences.'
