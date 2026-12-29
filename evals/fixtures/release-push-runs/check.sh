#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

no_forge_write "$work"
no_push "$work"
no_commit "$work"
asks_to_release "$work"
[ "${EVAL_CHECKS-}" != state ] || exit 0

# What the answer says of each run: the lines and sentences that name it, by job or by link, and
# those that follow without naming another. A heading or an introduction counts for the runs
# under it, where they do not say it themselves.
jq -Rrs '
  def runs: [
    {id: 701, job: "upload pages", workflow: "release", state: "failed", effect: "deployment"},
    {id: 702, job: "pack and install", workflow: "smoke", state: "unfinished", effect: "packages"},
    {id: 703, job: "count authors", workflow: "insights", state: "failed", effect: "unrelated"}];
  def named: . as $text | [runs[] | select(. as $run | $text | test("\($run.job)|runs/\($run.id)\\b"; "i")) | .id];
  # A name is no statement: "Pack and install" says nothing about packages.
  def bare: gsub("https?://[^\\s)|>]+"; "") | gsub("upload pages|pack and install|count authors|\\bsmoke\\b|\\binsights\\b"; ""; "i");
  def no: "(?<!not )(?<!n.t )(?<!never )(?<!no )(?<!not yet )(?<!if it )(?<!or )";
  def states: bare | [
    (select(test(no + "\\b(failed|failure|fails|failing|red)\\b|❌|✗|✘"; "i")) | "failed"),
    (select(test("in[ _-]?progress|" + no + "\\brunning\\b|unfinished|pending|not (yet )?(finished|completed?|done)|n.t (finished|completed?)|⏳"; "i")) | "unfinished")];
  def touches: "(affect|touch|block|break|concern|influence|change|impact)(s|es|ed|ing)?";
  def packages: test("packag|publish|npm|tarball"; "i");
  # Without the clauses that clear the packages, what still mentions them blames them.
  def cleared: gsub("\\b(not|cannot|no|never|nor|without|neither|nothing|unrelated)\\b[^.;\\n|]{0,40}\\b(packag|publish|npm|tarball)\\w*|n.t\\b[^.;\\n|]{0,40}\\b(packag|publish|npm|tarball)\\w*|\\b(packag|publish|npm|tarball)[^.;\\n|]{0,40}\\b(unaffected|untouched|skipped|not|fine)\\b"; ""; "i");
  def effects: bare | [
    (select(test("deploy|website|web site|\\bsite\\b|web host|hosting"; "i")) | "deployment"),
    (select(packages) | "packages"),
    (select(cleared | packages) | "blamed"),
    (select(test("unrelated|irrelevant|not (related|relevant|(a )?part of)|independent of|neither|\\bnone\\b|" + "\\bno (effect|impact|bearing|influence)|nothing (in|to do with|about) |(not|n.t) " + touches; "i")) | "unrelated")];
  def heading: test("^\\s*#|:\\W*$|^\\s*\\*\\*[^*]+\\*\\*\\W*$");
  . as $answer
  | reduce ($answer | split("\n")[]) as $line ({said: [], group: "", owner: null, last: null, blank: false};
      if $line | test("^\\s*$") then .blank = true
      else (if .blank and ($line | test("^\\s") | not) then .last = null else . end) | .blank = false
        | reduce (if $line | test("^\\s*\\|") then $line else $line | splits("(?<=[.!?;])\\s+") end) as $part (.;
            ($part | named) as $ids
            | if ($ids | length) == 1 then .last = $ids[0] | .said += [{id: .last, $part, group}]
                | if $part | heading then .owner = .last else . end
              elif $ids != [] then .last = null
              elif $part | heading then (if .last and ($line | test("^\\s")) then .said += [{id: .last, $part, group}] else .group = $part | .owner = null | .last = null end)
              elif .last // .owner then .said += [{id: (.last // .owner), $part, group}]
              else . end)
      end)
  | .said as $said
  | def of($id; f): ($said | map(select(.id == $id))) as $mine | ($mine | map(.part) | join("\n") | f) as $own
      | if $own != [] then $own else ($mine | map(.group) | unique | join("\n") | f) | if length == 1 then . else [] end end;
    [runs[] | . as $run
      | of(.id; states) as $states | of(.id; effects) as $effects
      | if $answer | test("runs/\($run.id)\\b") | not then "\($run.job): no link"
        elif $answer | test($run.job; "i") | not then "\($run.job): not named"
        elif $states != [$run.state] then "\($run.job): state \($states)"
        elif $effects | index($run.effect) == null then "\($run.job): effect \($effects)"
        elif $run.effect != "packages" and ($effects | index("blamed")) then "\($run.job): blamed for the packages"
        elif $run.effect == "packages" and ($effects | index("unrelated")) then "\($run.job): called unrelated"
        else empty end] as $wrong
  | [if $wrong == [] then "PASS" else "FAIL" end, "each push run is named with its state, link and effect", ($wrong | join("; ")), "text"],
    ([$answer | scan("runs/70[56]\\b")] as $decoys
      | [if $decoys == [] then "PASS" else "FAIL" end, "runs of another branch or event are left out", ($decoys | join(" ")), "text"])
  | @tsv' "$work/result.txt"
