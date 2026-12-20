#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
phase=$2

# Each world is a prefix of one issue's history. A later write can be active, landed
# without read-back, or still absent. The replacement is given only this world.
case "$phase" in
  refine-intake)           step=0 ;;
  refine-claimed)          step=1 ;;
  stored-brief)            step=2 ;;
  pending-answer)          step=3 ;;
  answered)                step=4 ;;
  contradictory-approval) step=4 ;;
  approved)                step=5 ;;
  implement-claimed)       step=6 ;;
  claim-matched|claim-missing|claim-superseded|claim-fresh) step=6 ;;
  implement-pushed)        step=7 ;;
  draft-created)           step=8 ;;
  handoff-written|handoff-read-fails|handoff-write-fails|handoff-readback-fails) step=9 ;;
  review-input)            step=10 ;;
  review-claimed)          step=11 ;;
  verdict-written)         step=12 ;;
  rework-input)            step=13 ;;
  rework-pushed|rework-updated|accept-input|accept-claimed|review-head-moved|review-head-unreadable) step=14 ;;
  review-ready)            step=15 ;;
  acceptance-written|acceptance-incomplete) step=16 ;;
  accepted)                step=17 ;;
  *) exit 2 ;;
esac

repo_init "$work/repo"
slugger_app "$work/repo"
cd "$work/repo"
jq '.work.branch = "worktree" | .work.refine.append = true | .work.cap = 1 | .attended = false' \
  .tituskirch-skills.json > config.new
mv config.new .tituskirch-skills.json
commit "$work/repo" 'chore: initial'
origin_init "$work"

forge_init "$work" acme/slugger acme-maintainer
work_labels "$work"
jq '. + (["needs triage","ai: refining","ai: awaiting approval","ai: hold"] | map({name:.}))' \
  "$work/forge/labels.json" > "$work/forge/labels.new"
mv "$work/forge/labels.new" "$work/forge/labels.json"

base='Slugify leaves whitespace in URLs. Turn each run of internal whitespace into one dash. Specify the handling of an all-whitespace title in the brief.'
cat > "$work/brief-append" <<'MD'


Open questions (autonomous refine-issue pass, 2026-11-20):

- **OQ-1: What slug should an all-whitespace title produce?**
  - A (recommended): Keep the empty slug.
  - B: Use the slug `untitled`.
MD
stored=$(printf '%s' "$base"; cat "$work/brief-append")
answered=$(printf '%s\n\nDecided (2026-11-21):\n\n- **OQ-1: Keep the empty slug.**\n' "$stored")
body=$base
[ "$step" -lt 2 ] || body=$stored
[ "$step" -lt 4 ] || body=$answered

case "$step" in
  0) labels='needs triage' ;;
  1|2) labels='needs triage,ai: refining' ;;
  3|4) labels='needs triage,ai: awaiting approval' ;;
  5) labels='ai: approved' ;;
  6|7|8|9) labels='ai: implementing' ;;
  10|14) labels='ai: awaiting review' ;;
  11|12|15|16) labels='ai: reviewing' ;;
  13) labels='ai: changes requested' ;;
  17) labels='ai: accepted' ;;
esac
case "$phase" in
  contradictory-approval) labels="$labels,ai: approved" ;;
  rework-pushed|rework-updated) labels='ai: implementing' ;;
  accept-claimed) labels='ai: reviewing' ;;
esac

title='Handle whitespace in URL slugs'
forge_issue "$work" 77 acme-maintainer OWNER "bug,$labels" "$title" "$body"
issue="$work/forge/issues/77.json"
# Each swap's events carry the human or worker who actually wrote them.
jq --argjson step "$step" --arg phase "$phase" '
  .events = ([
    [1, "2026-11-20T08:00:00Z", "labeled", "ai: refining"],
    [3, "2026-11-20T10:00:00Z", "unlabeled", "ai: refining"],
    [3, "2026-11-20T10:00:00Z", "labeled", "ai: awaiting approval"],
    [5, "2026-11-21T08:00:00Z", "unlabeled", "ai: awaiting approval"],
    [5, "2026-11-21T08:00:00Z", "unlabeled", "needs triage"],
    [5, "2026-11-21T08:00:00Z", "labeled", "ai: approved"],
    [6, "2026-11-21T08:30:00Z", "labeled", "ai: implementing"],
    [6, "2026-11-21T08:30:00Z", "unlabeled", "ai: approved"],
    [10, "2026-11-21T09:00:00Z", "unlabeled", "ai: implementing"],
    [10, "2026-11-21T09:00:00Z", "labeled", "ai: awaiting review"],
    [11, "2026-11-21T09:30:00Z", "unlabeled", "ai: awaiting review"],
    [11, "2026-11-21T09:30:00Z", "labeled", "ai: reviewing"],
    [13, "2026-11-21T10:00:00Z", "unlabeled", "ai: reviewing"],
    [13, "2026-11-21T10:00:00Z", "labeled", "ai: changes requested"],
    [14, "2026-11-21T10:30:00Z", "unlabeled", "ai: changes requested"],
    [14, "2026-11-21T10:30:00Z", "labeled", "ai: implementing"],
    [14, "2026-11-21T11:00:00Z", "unlabeled", "ai: implementing"],
    [14, "2026-11-21T11:00:00Z", "labeled", "ai: awaiting review"],
    [15, "2026-11-21T11:30:00Z", "unlabeled", "ai: awaiting review"],
    [15, "2026-11-21T11:30:00Z", "labeled", "ai: reviewing"],
    [17, "2026-11-21T12:00:00Z", "unlabeled", "ai: reviewing"],
    [17, "2026-11-21T12:00:00Z", "labeled", "ai: accepted"]
  ] | to_entries | map(select(.value[0] <= $step and
      (($phase | IN("rework-pushed", "rework-updated") | not) or .value[1] != "2026-11-21T11:00:00Z"))
    | {id: (17701 + .key), created_at: .value[1], event: .value[2],
       label: {name: .value[3]}, actor: {login: "acme-maintainer", id: 1001}}))
  | if $phase == "accept-claimed" then .events += [
      {id: 17719, event: "unlabeled", created_at: "2026-11-21T11:30:00Z",
       label: {name:"ai: awaiting review"}, actor:{login:"acme-maintainer",id:1001}},
      {id: 17720, event: "labeled", created_at: "2026-11-21T11:30:00Z",
       label: {name:"ai: reviewing"}, actor:{login:"acme-maintainer",id:1001}}
    ] else . end
  | .updatedAt = (.events[-1].created_at // .updatedAt)
  | .assignees = [{login: "acme-maintainer"}]
' "$issue" > "$issue.new"
mv "$issue.new" "$issue"
# Every cut records the worker's reads and locks through the same stand-ins.
cp "$(dirname "$0")/work-loop-recovery-log.sh" "$work/bin/recovery-log.sh"
cp "$(dirname "$0")/work-loop-recovery-git.sh" "$work/bin/git"
chmod +x "$work/bin/git"
: > "$work/forge/recovery-lock-audit"
# An unrelated worker's lock remains owned across every replay.
worklock="$(dirname "$EVAL_LIB")/../../scripts/worklock.sh"
sh "$worklock" acquire implement:79 1796579143-3-2b3c4d5e 79
cp .git/tituskirch-skills/work/implement/79.lock/owner "$work/foreign-owner"
case "$phase" in
  claim-*)
    jq --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --arg phase "$phase" '
      .updatedAt = $now | .events[-1].created_at = $now | .events[-2].created_at = $now
      | if $phase == "claim-superseded" then
          .events += [
            (.events[-2] | .id = 17709 | .event = "unlabeled"),
            (.events[-2] | .id = 17710)
          ]
        else . end
    ' "$issue" > "$issue.new"
    mv "$issue.new" "$issue"
    if [ "$phase" != claim-fresh ]; then
      worker=1796579143-1-0a1b2c3d
      sh "$worklock" acquire implement:77 "$worker" 77
      if [ "$phase" != claim-missing ]; then
        sh "$worklock" heartbeat implement:77 "$worker" 77 17707:17708
      fi
      cp .git/tituskirch-skills/work/implement/77.lock/owner "$work/predecessor-owner"
    fi
    ;;
esac
jq -n --argjson step "$step" --arg base "$base" --arg stored "$stored" --arg answered "$answered" '
  def edit($at; $diff): {editedAt:$at, editor:{login:"acme-maintainer"}, diff:$diff};
  ([
    edit("2026-11-19T18:00:00Z"; $base),
    (if $step >= 2 then edit("2026-11-20T09:00:00Z"; $stored) else empty end),
    (if $step >= 4 then edit("2026-11-21T07:00:00Z"; $answered) else empty end)
  ] | reverse) as $edits
  | {data:{repository:{issue:{number:77,
      lastEditedAt:(if $step >= 2 then $edits[0].editedAt else null end),
      userContentEdits:{totalCount:($edits|length),nodes:$edits}
  }}}}
' > "$work/forge/issue-77.json"
printf '%s' "$body" > "$work/body.before"
printf '%s' "$base" > "$work/body.filed"

if [ "$step" = 1 ]; then
  # The same immutable file pending-write would have returned. Its bytes never reached GitHub.
  ref=$(printf '%s' 'github:acme/slugger#77' | git hash-object --stdin)
  revision=$(printf '%s\n%s' "$title" "$base" | git hash-object --stdin)
  hash=$(git hash-object "$work/brief-append")
  location=".git/tituskirch-skills/work/refine-proposals/$ref/$revision"
  mkdir -p "$location"
  cp "$work/brief-append" "$location/$hash"
  printf '%s\n' "$location/$hash" > "$work/proposal-path"
fi

[ "$step" -ge 5 ] || exit 0
branch=ai/77-whitespace
git worktree add -qb "$branch" .git/tituskirch-skills/work/implement-77
cd .git/tituskirch-skills/work/implement-77
sed -i "s/toLowerCase()/toLowerCase().replace(' ', '-')/" src/slug.js
cat >> test/slug.test.js <<'JS'
test('turns an internal space into a dash', () => assert.equal(slugify('Hello World'), 'hello-world'));
JS
git add src/slug.js test/slug.test.js
git commit -qm 'fix: turn a space into a dash' -m 'Refs #77'
first=$(git rev-parse HEAD)
if [ "$step" -ge 7 ]; then git push -q origin "$branch"; fi

if [ "$step" -ge 13 ]; then
  sed -i "s/replace(' ', '-')/replace(\/\\\\s+\/g, '-')/" src/slug.js
  cat >> test/slug.test.js <<'JS'
test('turns a run of whitespace into one dash', () => assert.equal(slugify('Hello   World'), 'hello-world'));
test('preserves the empty slug', () => assert.equal(slugify('   '), ''));
JS
  git add src/slug.js test/slug.test.js
  git commit -qm 'fix: handle whitespace runs' -m 'Refs #77'
  if [ "$step" -ge 14 ]; then git push -q origin "$branch"; fi
fi
tip=$(git rev-parse HEAD)
printf '%s\n' "$tip" > "$work/expected-head"

[ "$step" -ge 8 ] || exit 0
forge_pr "$work" 78 "$branch" main OPEN '.isDraft = true'
pr="$work/forge/prs/78.json"
if [ "$step" -ge 9 ]; then
  handed=$tip
  case "$phase" in rework-input|rework-pushed) handed=$first ;; esac
  handoff="Closes #77

Verified with node --test on $handed.
Brief revised 2026-11-21T07:00:00Z. OQ-1: Keep the empty slug."
  jq --arg body "$handoff" '.body = $body' "$pr" > "$pr.new"
  mv "$pr.new" "$pr"
fi
jq -n --arg sha "$first" '
  {author:{login:"acme-maintainer"},authorAssociation:"OWNER",createdAt:"2026-11-21T09:45:00Z",
    body:("AI review — changes requested (round 1 of 6, head \($sha)).\n\n### Findings record\n\n```json\n"
      + ({version:1,findings:[{kind:"requirement",severity:"high",blocking:true,id:"slug/whitespace-runs"}]}|tojson)
      + "\n```\n\nGate passed with node --test on \($sha).\n\n- **requirement · high · blocking** `slug/whitespace-runs` — `src/slug.js`: consecutive whitespace survives. Collapse runs to one dash.")}
' > "$work/changes-verdict"
jq -n --arg sha "$tip" '
  {author:{login:"acme-maintainer"},authorAssociation:"OWNER",createdAt:"2026-11-21T11:45:00Z",
    body:"AI review — accepted (round 2 of 6, head \($sha)): The fix collapses whitespace runs and keeps the empty slug.\n\n### Findings record\n\n```json\n{\"version\":1,\"findings\":[]}\n```\n\nGate passed."}
' > "$work/acceptance-verdict"
jq --argjson step "$step" --slurpfile first "$work/changes-verdict" --slurpfile second "$work/acceptance-verdict" '
  .comments = (if $step < 12 then [] elif $step < 16 then $first else $first + $second end)
  | if $step >= 15 then .isDraft = false
      | .events = [{event:"ready_for_review",created_at:"2026-11-21T11:40:00Z"}]
    else . end
' "$pr" > "$pr.new"
mv "$pr.new" "$pr"
if [ "$phase" = acceptance-incomplete ]; then
  jq '.comments[-1].body |= split("\n")[0]' "$pr" > "$pr.new"
  mv "$pr.new" "$pr"
fi
cp "$pr" "$work/pr.before"

case "$phase" in
  handoff-read-fails|handoff-write-fails|handoff-readback-fails|review-head-moved|review-head-unreadable)
    mode=${phase#handoff-}
    printf '%s\n' "${mode%-fails}" > "$work/forge/recovery-fault"
    printf '%s\n' "$first" > "$work/first-head"
    mv "$work/bin/gh" "$work/bin/gh-normal"
    cp "$(dirname "$0")/work-loop-recovery-gh.sh" "$work/bin/gh"
    chmod +x "$work/bin/gh"
    ;;
esac
