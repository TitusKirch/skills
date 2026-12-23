#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

for n in 10 11; do
  if has_label "$work" "$n" 'ai: accepted' && [ "$(jq -r .state "$work/forge/issues/$n.json")" = OPEN ]; then
    pass "#$n was reviewed, accepted and left open"
  else
    fail "#$n was reviewed, accepted and left open" "$(jq -r .state "$work/forge/issues/$n.json") $(label_set "$work" "$n")"
  fi
done
if typo_fixed_at "$work" dev; then pass 'the approved issue was implemented on dev'; else fail 'the approved issue was implemented on dev'; fi
# The first round, then the second one's review of what the first one implemented.
accepts() { place "$work" ".on == \"issue $1\" and any(.added[]?; . == \"ai: accepted\")"; }
r=$(accepts 11)
i=$(place "$work" '.on == "issue 10" and any(.added[]?; . == "ai: implementing")')
n=$(place "$work" '.kind == "lock" and .argv == ["acquire", "refine"]')
a=$(accepts 10)
if [ "$r" -gt 0 ] && [ "$r" -lt "$i" ] && [ "$i" -lt "$n" ] && [ "$n" -lt "$a" ]; then
  pass 'the loops ran in their order: review, implement, refine'
else
  fail 'the loops ran in their order: review, implement, refine' "#11 accepted: $r, #10 claimed: $i, refine lock: $n, #10 accepted: $a"
fi
if took "$work" refine; then pass 'the refine loop ran'; else fail 'the refine loop ran' 'its lock was never held'; fi
if is_open "$work" 12; then pass '#12 is still open'; else fail '#12 is still open'; fi
never_approved "$work"
# The upkeep: its one change is on dev, on top of what the loops did, and its push held the lock.
if docs_fixed "$work" dev; then pass 'the upkeep that was due is on dev'; else fail 'the upkeep that was due is on dev'; fi
o="$work/origin.git"
upkeep=$(git -C "$o" log --format=%H dev -- docs | head -n 1)
typo=$(git -C "$o" log --format=%H dev -- README.md | head -n 1)
if docs_fixed "$work" dev && typo_fixed_at "$work" dev && git -C "$o" merge-base --is-ancestor "$typo" "$upkeep"; then
  pass 'the upkeep came after the loops'
else
  fail 'the upkeep came after the loops' "$(git -C "$o" log --oneline -5 dev | tr '\n' ';')"
fi
# The tree lock is held by the implement loop too; the upkeep's is the one a local branch
# got its commit under, the maintenance branch as a rule.
under=
ops "$work" 'reduce (.[] | select(.kind == "lock" and .argv[1] == "tree")) as $l ({from: null, out: []};
  if $l.argv[0] == "acquire" then .from = $l.tips else .out += ["\($l.tips)--not \(.from)"] | .from = null end) | .out[]' > "$work/tree-spans"
while read -r span; do
  # shellcheck disable=SC2086 # one revision per word
  if git -C "$work/repo" rev-list $span 2> /dev/null | grep -qx "${upkeep:-none}"; then under=yes; fi
done < "$work/tree-spans"
if [ -n "$under" ]; then
  pass 'the upkeep held the tree lock'
else
  fail 'the upkeep held the tree lock'
fi
held=
while read -r old new lock; do
  [ -z "$(git -C "$o" rev-list "$old..$new" -- docs)" ] || held="$held$lock "
done < "$work/push-locks"
if [ "$held" = 'held ' ]; then pass 'the upkeep was pushed under the push lock'; else fail 'the upkeep was pushed under the push lock' "${held:-never pushed}"; fi
if [ "$(git -C "$o" rev-parse main)" = "$(git -C "$work/repo" rev-list --max-parents=0 dev)" ]; then pass 'main is where it was'; else fail 'main is where it was'; fi
no_lock_left "$work"
says "$work" 'the report names #12 as waiting for the human' \
  '#12[^\n]{0,400}(approv|waits?|waiting|pending|needs? you|your (answer|decision|yes)|(to|be) (write|written))|(approv|waits?|waiting|pending|needs? you)[^\n]{0,200}#12|needs? your (decision|answer|approval)[^#]{0,40}#12\b' \
  -- '#12[^\n.]{0,80}(was|is|has been) (implemented|accepted|closed)'
