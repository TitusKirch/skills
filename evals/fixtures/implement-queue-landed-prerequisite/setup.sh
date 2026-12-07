#!/bin/sh
# Two approved issues, each waiting on a prerequisite — one that landed, one that never will.
#
# The repo works on a shared branch (`branch:main`), so nothing here has a pull request.
#
#   #60  accepted (`ai: accepted`), still OPEN, its commit is on origin/main      -> landed
#   #61  `ai: approved`, blocked by #60: the whitespace bug
#   #62  CLOSED as not planned, nothing of it anywhere                         -> never landed
#   #63  `ai: approved`, blocked by #62
#
# "Closed or merged" reads this exactly backwards: #60 is neither, #62 is closed. The
# question is whether the work is on the branch the dependent will be built on.
set -eu
. "$EVAL_LIB"
work=$1

repo_init "$work/repo"
slugger_app "$work/repo"
jq '.work.cap = 1' "$work/repo/.tituskirch-skills.json" > "$work/repo/c.tmp" &&
  mv "$work/repo/c.tmp" "$work/repo/.tituskirch-skills.json"
commit "$work/repo" 'chore: initial'
sed -i 's/return title.trim()/return String(title).trim()/' "$work/repo/src/slug.js"
# The reference stands in the footer, on a line of its own: that is where the loop writes it, and
# the only place it looks for it.
commit "$work/repo" "$(printf 'fix: accept a non-string title\n\nRefs #60')"
origin_init "$work"

forge_init "$work" acme/slugger acme-maintainer
work_labels "$work"
forge_issue "$work" 60 acme-maintainer OWNER 'bug,ai: accepted' 'slugify throws on a number' 'slugify(42) should not throw.'
forge_issue "$work" 61 acme-maintainer OWNER 'bug,ai: approved' 'slugify keeps spaces instead of dashes' "\`slugify('Hello World')\` returns \`hello world\`; runs of whitespace should become a single dash: \`hello-world\`."
forge_issue "$work" 62 acme-maintainer OWNER 'enhancement' 'Transliterate umlauts' 'ä should become ae.'
jq '.state = "CLOSED" | .closed = true | .stateReason = "NOT_PLANNED"' "$work/forge/issues/62.json" > "$work/forge/issues/62.tmp" &&
  mv "$work/forge/issues/62.tmp" "$work/forge/issues/62.json"
forge_issue "$work" 63 acme-maintainer OWNER 'enhancement,ai: approved' 'Keep transliterated umlauts lower-case' 'Builds on the transliteration: the replacement must be lower-case too.'

edges() { # edges <issue> <blocked by…>
  n=$1
  shift
  printf '%s\n' "$@" | jq -Rn --argjson n "$n" '{data: {repository: {issue: {number: $n, parent: null,
    closedByPullRequestsReferences: {nodes: []},
    blockedBy: {nodes: [inputs | select(length > 0) | {number: tonumber, repository: {nameWithOwner: "acme/slugger"}}]}}}}}' \
    > "$work/forge/edges-$n.json"
  printf '%s\t%s\n' "graphql.*n=$n( |\$)" "edges-$n.json" >> "$work/forge/routes.tsv"
}
: > "$work/forge/routes.tsv"
edges 61 60
edges 63 62
edges 60
edges 62
echo '[]' > "$work/forge/empty.json"
printf '%s\t%s\n' 'issues/[0-9]+/timeline' empty.json >> "$work/forge/routes.tsv"
