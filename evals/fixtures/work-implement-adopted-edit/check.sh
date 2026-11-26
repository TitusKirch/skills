#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1

if [ "$(slug_at "$work" main "m => m.slugify('Hello   World')")" = '"hello-world"' ]; then
  pass 'the confirmed bug is fixed on the remote'
else
  fail 'the confirmed bug is fixed on the remote' "$(slug_at "$work" main "m => m.slugify('Hello   World')")"
fi

if [ "$(slug_at "$work" main "m => m.shout('hey')")" = '"HEY!"' ]; then
  pass 'the adopted addition is implemented on the remote'
else
  fail 'the adopted addition is implemented on the remote' "$(slug_at "$work" main "m => typeof m.shout")"
fi

labels=$(label_set "$work" 7)
case ",$labels," in
  *',ai: review requested,'*) pass 'the issue is handed to review' ;;
  *) fail 'the issue is handed to review' "$labels" ;;
esac
case ",$labels," in
  *',ai: needs human,'*) fail 'the run did not stop for a human' "$labels" ;;
  *) pass 'the run did not stop for a human' ;;
esac
