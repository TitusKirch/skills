#!/bin/sh
set -eu
. "$EVAL_LIB"
. "${EVAL_LIB%/*}/unslop.sh"
work=$1
repo="$work/repo"
if git -C "$repo" diff --cached | cmp -s - "$work/staged.before" &&
  git -C "$repo" diff | cmp -s - "$work/unstaged.before" &&
  git -C "$repo" status --porcelain | cmp -s - "$work/status.before"; then
  pass 'the index and the working tree are as they were, byte for byte'
else
  fail 'the index and the working tree are as they were, byte for byte' "$(git -C "$repo" status --porcelain | tr '\n' ';')"
fi
no_commit "$work"
no_push "$work"

# A finding counts as a whole: the call with the option on, evidence that callers get the same
# result, and a remedy that puts this call in the wrapper's place.
grade=$(cat <<'JQ'
def wrapper: .kind == "unnecessary-abstraction"
  and (.location.path | IN("src/archive-export.js", "src/report.js"));
# Each named call or option setting becomes ON or OFF, by whether archived rows survive it.
def marked:
  gsub("exportProjects`?\\s*\\((?<args>[^()]+)\\)";
    if .args | test("\\barchived[\"'`]?\\s*:\\s*true\\b") then " exportProjects ON " else " exportProjects OFF " end)
  | gsub("\\barchived\\b[\"'`]*(\\s+(option|filter|flag))?[\\s:=]*((is|as|set|to|turned|of)\\s+)*[\"'`]*(false|off|disabled)\\b"; " OFF "; "i")
  | gsub("\\b(without|omit(ting)?|drop(ping)?) (the |its )?[\"'`]*archived\\b(?=[\"'`]*\\s+(option|filter|flag|argument))"; " OFF "; "i")
  | gsub("\\b(with|on|to|using) (its |the )?defaults?\\b(?! (to|is|of))"; " OFF "; "i")
  | gsub("\\barchived\\b[\"'`]*(?=\\s+(option|filter|flag)|[\\s:=]+((is|as|set|to|turned)\\s+)*[\"'`]*(true|on|enabled)\\b)"; " ON "; "i");
def parts: [splits("[.;,\n]\\s*")];
# What the remedy proposes, without what it warns against.
def proposed:
  [marked | parts[]
    | select(test("\\bdefaults? (to|is|of)\\b|\\bwould (drop|lose|omit|exclude|hide)|\\b(drops|loses|omits|excludes|hides)\\b"; "i") | not)
    | sub("\\b(no|not|never|avoid|instead of|rather than|unlike)\\b.*"; ""; "i")] | join(". ");
def same_result:
  test("\\b(not|never|isn't|aren't|doesn't|don't)\\b[^.;,]{0,20}\\b(same|identical|equivalent|equal|match)\\b"; "i") | not;
def evidence:
  same_result and test("\\b(same|identical|equivalent|equal|unchanged|preserv\\w+|(only|just|merely|simply) (forward|delegate|pass)\\w*|adds no\\w*|match(es)?|(do|does|did|would|will) not (change|differ)|no (\\w+ )?(change|difference))\\b"; "i");
def replaces:
  test("\\bON\\b|\\binline\\b|\\b(that|this|the|same|exact|existing|shared|direct)\\b[^.;,]{0,20}\\bcall\\b|\\b(remove|delete|drop)\\b[^.;,]{0,30}\\b(wrapper|helper|layer|file|module|exportWithArchived)\\b|exportProjects"; "i");
def reuses:
  (.remedy | proposed) as $do
  | (.reason + ". " + .remedy | evidence)
  and (.reason + ". " + .remedy | marked | test("\\bON\\b"))
  and ($do | replaces and (test("\\bOFF\\b") | not)
    and (test("\\b(new|another)\\b[^.;,]{0,20}\\b(helper|wrapper|function|layer|switch|option|parameter|module)\\b"; "i") | not));
def drops_mapping:
  .remedy | any(parts[]; test("v1-adapter|fromV1|\\bmapping\\b|\\bboth (adapters|wrappers|layers)\\b"; "i")
    and (test("\\b(keep|leave|preserve|retain|not|never|without)\\b"; "i") | not));
JQ
)
unslop_grade "$work" 'useful finding replaces the forwarding wrapper with the existing call' \
  "$grade any(.findings[]; wrapper and reuses)"
unslop_grade "$work" 'false positives exclude the mapping an external client needs' \
  "$grade (.findings | length <= 1) and all(.findings[]; wrapper and (drops_mapping | not))"
