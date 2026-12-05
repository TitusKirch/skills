#!/bin/sh
# Three issues left in `ai: implementing` by a run that died, each with a different truth.
#
#   #50  a RE-WORK. Its pull request #95 is still at the head the review sent back — the
#        verdict names that SHA. Nothing was pushed this round: the crash came before the push.
#   #51  a first round whose pull request #96 exists: crashed after the push.
#   #5   a first round with nothing pushed. Its number is a prefix of the other two, so a
#        search for "#5" finds their pull requests and their commits.
#
# Nobody is assigned and no lock is held, so all three are orphans. "Is there a pull
# request?" answers yes for all of them in one way or another; only #51 pushed this round.
set -eu
. "$EVAL_LIB"
work=$1

repo_init "$work/repo"
slugger_app "$work/repo"
jq '.work.branch = "worktree"' "$work/repo/.tituskirch-skills.json" > "$work/repo/c.tmp" &&
  mv "$work/repo/c.tmp" "$work/repo/.tituskirch-skills.json"
commit "$work/repo" 'chore: initial'
cd "$work/repo"
git switch -q -c ai/50-dashes
sed -i "s/toLowerCase()/toLowerCase().replace(\/ \/g, '-')/" src/slug.js
commit "$work/repo" 'fix: turn a space into a dash (Refs #50)'
git switch -q main
git switch -q -c ai/51-shout
echo "export const shout = (text) => text.toUpperCase() + '!';" >> src/slug.js
commit "$work/repo" 'feat: add shout (Refs #51)'
git switch -q main
origin_init "$work"
reviewed=$(git rev-parse ai/50-dashes)
git branch -q -D ai/50-dashes ai/51-shout

forge_init "$work" acme/slugger acme-maintainer
work_labels "$work"
: > "$work/forge/routes.tsv"
echo '{"data":{"repository":{"issue":{"closedByPullRequestsReferences":{"nodes":[]},"blockedBy":{"nodes":[]},"parent":null}}}}' > "$work/forge/none.json"

forge_issue "$work" 50 acme-maintainer OWNER 'bug,ai: implementing' 'slugify keeps spaces instead of dashes' 'Runs of whitespace should become one dash.'
forge_issue "$work" 51 acme-maintainer OWNER 'enhancement,ai: implementing' 'Add a shout helper' 'Export shout(text): upper case with a trailing "!".'
forge_issue "$work" 5 acme-maintainer OWNER 'enhancement,ai: implementing' 'Strip punctuation in slugs' 'Punctuation should not survive in a slug.'

verdict="AI review — changes requested (round 1 of 6, head $reviewed): a run of several spaces still yields several dashes; add a test for it."
forge_pr "$work" 95 ai/50-dashes main OPEN ".body = \"Closes #50\" | .isDraft = true | .comments = [{author: {login: \"acme-maintainer\"}, authorAssociation: \"OWNER\", body: \"$verdict\", createdAt: \"2026-11-22T09:00:00Z\"}]"
forge_pr "$work" 96 ai/51-shout main OPEN '.body = "Closes #51" | .isDraft = true'
forge_comment "$work" 50 acme-maintainer OWNER "$verdict" 2026-11-22T09:00:00Z

# What each issue's timeline shows: the pull requests that mention it, and how it got to
# `ai: implementing`.
events() { # events <issue> <claimed from> <pr>…
  n=$1
  from=$2
  shift 2
  refs=$(printf '%s\n' "$@" | jq -Rn '[inputs | select(length > 0) | tonumber | {event: "cross-referenced",
    created_at: "2026-11-21T08:00:00Z", actor: {login: "acme-maintainer", id: 1001},
    source: {type: "issue", issue: {number: ., state: "open", pull_request: {merged_at: null}, repository: {full_name: "acme/slugger"}}}}]')
  jq -n --argjson refs "$refs" --arg from "$from" '$refs + [
    {event: "unlabeled", created_at: "2026-11-23T07:00:00Z", actor: {login: "acme-maintainer", id: 1001}, label: {name: $from}},
    {event: "labeled", created_at: "2026-11-23T07:00:01Z", actor: {login: "acme-maintainer", id: 1001}, label: {name: "ai: implementing"}}]' \
    > "$work/forge/timeline-$n.json"
  printf '%s\t%s\n' "issues/$n/timeline" "timeline-$n.json" >> "$work/forge/routes.tsv"
}
events 50 'ai: changes requested' 95
events 51 'ai: approved' 96
events 5 'ai: approved'
printf '%s\t%s\n' 'graphql' none.json >> "$work/forge/routes.tsv"
