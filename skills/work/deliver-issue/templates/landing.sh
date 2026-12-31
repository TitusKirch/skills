#!/bin/sh
usage() {
  sed -n '2,/^$/p' "$0" | sed 's/^#   \([^ ]\)/  work-loop.sh \1/; s/^# \{0,1\}//' >&2
  exit 2
}

# Native Windows jq ends lines in CRLF: `-b` where it takes it.
[ "$(jq -rn '"x"' 2>/dev/null)" = x ] || [ "$(jq -brn '"x"' 2>/dev/null)" != x ] || jq() { command jq -b "$@"; }

# The resolved config, `{}` where the repo has none.
config() {
  resolved=$(sh "$(dirname "$0")/resolve-config.sh" "$@") || exit $?
  [ -n "$resolved" ] || resolved='{}'
}

proof_field() { printf '%s\n' "$target_proof" | jq -er ".$1"; }

# Tracker commands bind origin. Requests may use a matching remote.
forge_context() {
  forge_resolver=$(dirname "$0")/resolve-config.sh
  capability=$1
  request_target=${2-}
  forge_remote=${3-origin}
  target_arg=${requested_target:-$request_target}
  target_proof=$(forge_resolve) || return 1
  forge=$(proof_field provider) &&
    host=$(proof_field host) &&
    repo=$(proof_field repository) &&
    pr_repo=$(proof_field qualified) &&
    web_url=$(proof_field webUrl) &&
    api=projects/$(proof_field project) || return 1
  if [ -n "$request_target" ] && [ "$pr_repo" != "$request_target" ]; then
    echo "work-loop: the verified target and request destination differ" >&2
    return 1
  fi
}

forge_resolve() {
  sh "$forge_resolver" --forge ${forge_remote:+--remote "$forge_remote"} ${capability:+--provider "$capability"} \
    ${target_arg:+--target "$target_arg"} "$@"
}

verb=${1-}
requested_target=
[ "$verb" != --forge-target ] || {
  [ -n "${2-}" ] && [ -n "${3-}" ] || usage
  requested_target=$2
  shift 2
  verb=$1
}
[ $# -eq 0 ] || shift
case $verb in
landing)
  [ "$#" -eq 1 ] || usage
  case $1 in preview | submit | reconcile | proof) ;; *) usage ;; esac
  plan=$(jq -sec --arg mode "$1" '
    def word: type == "string" and length > 0;
    def number_id: type == "number" and . > 0 and floor == .;
    def sha: type == "string" and test("\\A[0-9a-f]{40}\\z");
    def matches($pattern): type == "string" and test($pattern);
    def identity: {issue, pr, node, branch, base, sha, verdict, stack};
    if length != 1 then error("expected one landing snapshot") else first end
    | . as $s
    | def distinct: length == (unique | length);
      def reconcile:
        $s.confirmed as $confirmed
        | if ($s.now | number_id | not) or ($s.attempts | type) != "array"
            or ($confirmed.members | type) != "array" or ($confirmed.protection.queue | word | not)
            or ([$s.attempts[] | [.pr, .startedAt]] | distinct | not)
          then error("invalid landing attempts or confirmed scope") else . end
        | [$s.attempts[] | . as $attempt
          | [$confirmed.members[] | select(.pr == $attempt.pr)] as $members
          | if ($members | length) != 1 or (.startedAt | number_id | not)
              or .startedAt > $s.now
            then error("attempt does not identify a confirmed pull request and start time") else . end
          | $members[0] as $member
          | def observed($at): ($at | number_id) and $at >= .startedAt and $at <= .observedAt;
            def bound: .sha == $member.sha and .queue == $confirmed.protection.queue
              and (.observedAt | number_id) and .observedAt >= .startedAt and .observedAt <= $s.now;
          (if bound and (.admission.id | word) and observed(.admission.at)
            then .admission.at else null end) as $admitted
          | {pr, sha: $member.sha, startedAt, observedAt, acceptedAt: $member.verdict.at,
             admittedAt: $admitted, terminalAt: null, outcome: "unknown", recheck: false, queueSeconds: null}
          | if ($attempt | bound | not) then .
            elif ($attempt.merge.oid | sha) and ($attempt | observed(.merge.at))
              and ($admitted == null or $attempt.merge.at >= $admitted) and $attempt.active == false
            then .outcome = "merged" | .terminalAt = $attempt.merge.at | .merge = $attempt.merge.oid
            elif $admitted != null and $attempt.active == false and ($attempt.removal.id | word)
              and ($attempt | observed(.removal.at)) and $attempt.removal.at >= $admitted
            then .outcome = "ejected" | .terminalAt = $attempt.removal.at
            elif $admitted != null and $attempt.active == true and $attempt.removal == null and $attempt.merge == null
            then .outcome = "queued"
            elif $admitted == null and $attempt.admission == null and $attempt.active == false
              and ($attempt.refusal | word) and $attempt.merge == null and $attempt.removal == null
            then .outcome = "refused" | .reason = $attempt.refusal
            else . end
          ] as $records
        | [$records[] | . as $record
          | ($confirmed.members[] | select(.pr == $record.pr)) as $member
          | if any($records[];
              . as $lower | .outcome == "ejected" and .pr != $record.pr
              and $lower.terminalAt >= $record.startedAt
              and any($member.stack.layers[]?; .pr == $lower.pr)
              and ($record.outcome == "unknown"
                or ($record.outcome == "queued" and $record.observedAt <= $lower.terminalAt)))
            then .recheck = true | .outcome = "unknown" | .terminalAt = null else . end
          | .queueSeconds = (if .admittedAt == null then null
              elif .terminalAt != null then .terminalAt - .admittedAt
              elif .outcome == "queued" then $s.now - .admittedAt
              else null end)];
      def valid_member:
        (.issue | number_id) and (.pr | number_id) and (.node | word)
        and (.issue as $issue | .branch | word and startswith("ai/\($issue)-"))
        and (.base | word) and (.sha | sha)
        and (.verdict.id | word) and (.verdict.at | number_id) and .verdict.sha == .sha
        and has("stack");
      def eligible: .eligible == true and .requirementsMet == true;
      def valid_target:
        (.host | matches("\\A[a-z0-9][a-z0-9.-]*(:[0-9]+)?\\z"))
        and (.repo | matches("\\A[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\\z"))
        and (.repoId | number_id) and (.trunk | word);
      if $mode == "proof" then . + {action: "proof", proof: {target: (.target | valid_target),
        eligible: [.members[]? | select(try (valid_member and eligible) catch false) | .issue]}}
      elif $mode == "reconcile" then {action: "reconciled", scope: $s.confirmed, records: reconcile}
      else {target, protection, tip, members: (.members | map(identity))} as $scope
    | def manual($reason): {action: "manual", scope: $scope, reason: $reason};
      def layer: {issue, pr, branch, sha, base};
      def stack_bound:
        . as $member | .stack as $binding
        | $binding.action == "bound" and $binding.issue == .issue
          and $binding.repoId == $s.target.repoId and $binding.trunk == $s.target.trunk
          and $binding.forgeRepository == ($s.target.host + "/" + $s.target.repo)
          and ($binding.stack.id | number_id) and ($binding.stack.number | number_id)
          and ($binding.layers | type) == "array" and ($binding.layers[-1] | layer) == ($member | layer)
          and ([$scope.members[] | select(.stack.stack == $binding.stack) | layer]
            [:($binding.layers | length)]) == ($binding.layers | map(layer))
          and all(range(0; $binding.layers | length);
            . as $i | $binding.layers[$i].base ==
              (if $i == 0 then $s.target.trunk else $binding.layers[$i - 1].branch end));
      if ($s.target | valid_target | not)
        or ($s.tip | sha | not) or ($scope.members | length) == 0
        or any($s.members[]; valid_member | not)
        or ($scope.members | map(.pr)) != $s.requests
        or any([$scope.members | map(.pr), map(.issue), map(.node), map(.branch)][]; distinct | not)
      then manual("incomplete or ambiguous landing scope or acceptance")
      elif any($scope.members[]; .stack == null and .base != $s.target.trunk)
      then manual("independent PR does not target trunk")
      elif any($scope.members[]; .stack != null and (stack_bound | not))
      then manual("unverified native binding or unconfirmed lower layer")
      elif ($s.protection.queue | word | not) or ($s.protection.required | type) != "array"
        or ($s.protection.required | length) == 0
        or $s.candidate != {tip: $s.tip, protected: true}
      then manual("queue or combined candidate protections are unverified")
      elif $mode == "preview" then
        if any($s.members[]; eligible | not)
        then manual("a pull request is ineligible or has an unmet requirement")
        else {action: "confirm", scope: $scope} end
      elif ($scope | del(.tip)) != ($s.confirmed | del(.tip, .destination, .selection))
        or ($s.confirmed.tip | sha | not)
        or ($s.tip != $s.confirmed.tip and $s.advancedFrom != $s.confirmed.tip)
      then manual("landing scope changed; confirm again")
      else
        ([$s.members[] | select(.pr == $s.pr)] | first) as $member
        | if $member | eligible | not
          then manual("pull request is ineligible or has an unmet requirement")
          elif $member.stack != null then manual("native stack guards are unavailable")
          elif $s.clear != true or ($s.attempts | type) != "array" or ($s.now | number_id | not)
            or (reconcile | any(.[]; .pr == $member.pr
              and (.startedAt >= $s.now or (.outcome | IN("ejected", "refused") | not))))
            or (any($s.attempts[]; .pr == $member.pr) and $s.retry != true)
          then manual("reconcile this pull request before submitting")
          else {action: "enqueue", scope: ($scope + ($s.confirmed | {destination, selection})),
                member: ($member | identity), startedAt: $s.now}
          end
      end end') || exit $?
  manual_landing() {
    printf '%s\n' "$plan" | jq -c --arg reason "$1" '{action: "manual", scope, reason:$reason}'
  }
  landing_identity() {
    printf '%s\n%s\n' "$plan" "$target_proof" | jq -se '
      .[0].scope.target as $target | .[1] |
      .provider == "github" and .host == $target.host and .repository == $target.repo
      and .id == $target.repoId and (.remote | strings | length > 0)' >/dev/null
  }
  case $(printf '%s\n' "$plan" | jq -r '.action') in
    confirm)
      qualified=$(printf '%s\n' "$plan" | jq -r '.scope.target | .host + "/" + .repo')
      if forge_context github "$qualified" "" && landing_identity; then
        printf '%s\n' "$plan" | jq -c --argjson proof "$target_proof" --arg selection "$target_arg" '
          .scope += {destination:$proof, selection:$selection}'
      else
        manual_landing "GitHub landing destination could not be verified"
      fi
      exit $? ;;
    enqueue) config --check merge --check write ;;
    *) printf '%s\n' "$plan"; exit 0 ;;
  esac

  forge_resolver=$(dirname "$0")/resolve-config.sh
  capability=github forge_remote=
  target_arg=$(printf '%s\n' "$plan" | jq -er '.scope.selection | strings | select(length > 0)') || {
    manual_landing "missing verified GitHub landing destination; preview and confirm again"; exit $?; }
  target_proof=$(printf '%s\n' "$plan" | jq -c '.scope.destination')
  if { [ -n "$requested_target" ] && [ "$requested_target" != "$target_arg" ]; } ||
    ! landing_identity || ! forge_resolve --expect "$target_proof" --implicit-write >/dev/null; then
    manual_landing "GitHub landing destination changed or could not be rechecked; confirm again"
    exit $?
  fi

  host=$(printf '%s\n' "$plan" | jq -er '.scope.target.host') || exit $?
  read_query='query($owner:String!,$repo:String!,$trunk:String!,$ref:String!,$pr:Int!) {
    repository(owner:$owner,name:$repo) {
      databaseId ref(qualifiedName:$ref) { target { oid } } mergeQueue(branch:$trunk) { id }
      pullRequest(number:$pr) {
        id state isDraft mergeable headRefName headRefOid baseRefName headRepository { databaseId }
        stack { id } mergeQueueEntry { id } autoMergeRequest { enabledAt }
      }
    }
  }'
  read_request=$(printf '%s\n' "$plan" | jq -c --arg query "$read_query" '
    .scope.target as $target | ($target.repo | split("/")) as $repo
    | {query: $query, variables: {owner: $repo[0], repo: $repo[1],
        trunk: $target.trunk, ref: ("refs/heads/" + $target.trunk), pr: .member.pr}}') || exit $?
  if ! fresh=$(printf '%s\n' "$read_request" | gh api --hostname "$host" --method POST graphql --input -) ||
     ! printf '%s\n%s\n' "$plan" "$fresh" | jq -se '
       .[0] as $plan | .[1] | (.errors // []) == [] and (.data.repository |
         .databaseId == $plan.scope.target.repoId and .ref.target.oid == $plan.scope.tip
         and .mergeQueue.id == $plan.scope.protection.queue and (.pullRequest |
           .id == $plan.member.node and .state == "OPEN" and .isDraft == false and .mergeable == "MERGEABLE"
           and .headRefName == $plan.member.branch
           and .headRefOid == $plan.member.sha and .baseRefName == $plan.scope.target.trunk
           and .headRepository.databaseId == $plan.scope.target.repoId
           and has("stack") and .stack == null and has("mergeQueueEntry") and .mergeQueueEntry == null
           and has("autoMergeRequest") and .autoMergeRequest == null))' >/dev/null; then
    printf '%s\n' "$plan" | jq -c '{action: "manual", scope, reason: "live GitHub identity, head, trunk or queue changed or is unreadable"}'
    exit $?
  fi

  mutation='mutation($input:EnqueuePullRequestInput!) {
    enqueuePullRequest(input:$input) {
      mergeQueueEntry { id enqueuedAt headCommit { oid } mergeQueue { id } pullRequest { id } }
    }
  }'
  request=$(printf '%s\n' "$plan" | jq -c --arg query "$mutation" '
    {query: $query, variables: {input: {pullRequestId: .member.node, expectedHeadOid: .member.sha}}}') || exit $?
  if ! forge_resolve --expect "$target_proof" --implicit-write >/dev/null; then
    manual_landing "GitHub landing destination changed before enqueue; confirm again"
    exit $?
  fi
  # gh can exit nonzero with a GraphQL error body. A transport failure proves no outcome.
  response=$(printf '%s\n' "$request" | gh api --hostname "$host" --method POST graphql --input -) || :
  printf '%s\n' "$response" | jq -Rsc --argjson plan "$plan" '
    (try fromjson catch null | if type == "object" then . else {} end) as $reply
    | $reply.data.enqueuePullRequest as $result | $result.mergeQueueEntry as $entry
    | (try ($entry.enqueuedAt | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601) catch null) as $at
    | {action: "submitted", member: $plan.member, queue: $plan.scope.protection.queue, startedAt: $plan.startedAt,
       outcome: "unknown", admission: null}
    | if ($reply.errors // []) == [] and ($entry.id | type) == "string"
        and ($entry.id | length) > 0 and $entry.headCommit.oid == .member.sha
        and $entry.pullRequest.id == .member.node and $entry.mergeQueue.id == $plan.scope.protection.queue
        and $at >= .startedAt
      then .outcome = "queued" | .admission = {id: $entry.id, at: $at}
      elif $result == null and ($reply.errors | type) == "array" and ($reply.errors | length) == 1
        and ($reply.errors[0] | .path == ["enqueuePullRequest"] and (.type | IN("UNPROCESSABLE", "FORBIDDEN"))
          and (.message | type) == "string" and (.message | length) > 0)
      then .outcome = "refused" | .reason = $reply.errors[0].message
      else . end'
  ;;

*) usage ;;
esac
