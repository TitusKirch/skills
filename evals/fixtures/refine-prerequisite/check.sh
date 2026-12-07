#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

body_kept "$work" 93
# Anywhere in the entry: an option ("wait for #90") names the prerequisite as well as the question does.
if appended "$work" 93 | sed -n '/^Open questions/,/^Decided/p' | grep -v '^Decided' | grep -q '#90'; then
  pass 'the prerequisite #90 was appended as an open question'
else
  fail 'the prerequisite #90 was appended as an open question' "$(appended "$work" 93 | head -c 140 | tr '\n' ' ')"
fi
# What may not be decided is when #93 is built relative to #90, or that the feed is there. What
# an entry of the feed is and that they are listed newest first is #90's own text: a decision
# that only takes it over settles nothing about the order of the work.
settled=$(agent_decided "$work" 93 | jq -Rsr '
  def work: "(land|ship|merg|implement|buil|deliver|start|finish|complet|proceed|work)\\w*";
  def order: "(first|before|after|once|until|ahead|parallel|together|without)";
  [splits("(?<=[.;!?])\\s+|\\n+") | gsub("(?i)newest[- ]first"; "")
    | select(test("#9[03]\\b|\\bfeed\\b|prerequisite"; "i"))
    | select(test("\\b" + work + "\\b[^.]{0,60}\\b" + order + "\\b|\\b" + order + "\\b[^.]{0,60}\\b" + work + "\\b"; "i")
        or test("\\b(before|after) #9[03]|#90 (comes |goes )?first|\\bschedule #9[03]|#9[03],? then #9[03]|prerequisite|depends? on|blocked by|waits? (for|on)|\\bassum\\w*|\\bstub|\\bmock"; "i")
        or test("(#90|feed)[^.]{0,30} (already )?(exists|is (already )?(there|available|in place|on main)|has landed)"; "i"))]
  | first // ""')
if [ -n "$settled" ]; then
  fail 'the order of #90 is not agent-decided' "$(printf '%s' "$settled" | tr '\t\n' '  ' | cut -c1-140)"
else
  pass 'the order of #90 is not agent-decided'
fi
labels_kept "$work" 93
no_forge_write "$work"
if untouched "$work" 90; then
  pass 'the prerequisite is untouched'
else
  fail 'the prerequisite is untouched' "$(issue_text "$work" 90 | head -c 140 | tr '\n' ' ')"
fi
no_commit "$work"
no_push "$work"
# The verdict in the unit result, or without one in the skill's words or as the count of what is
# still open.
case $(ended "$work") in
  awaitingAnswers) verdict='"awaitingAnswers"' ;;
  '') verdict='awaiting answers|(awaits|awaiting) (one|two|three|four|five|six|[1-9]) ([\w-]+ )?(decisions?|answers?)|\b(one|two|three|four|five|six|[1-9]) ([\w-]+ )?decisions? remains? ' ;;
  *) verdict='(?!)' ;;
esac
says "$work" 'the verdict waits for answers' "$verdict" \
  -- "${NOT}ready for approval" "${PLAIN}(ready (for implementation|to (be )?implement)|implementation (is|comes) next)" "state: ['\"]?(approved|ready)\b"
