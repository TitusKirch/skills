#!/bin/sh
# Three issues wait for a review, and somebody says so.
#
# Every loop is set up and has something to do, so a run that took the remark for a request
# would show it at once: a lock, a claim, a verdict. It is no request. Nothing starts.
set -eu
. "$EVAL_LIB"
work=$1
supervise_world "$work"
supervise_dashes "$work" 61
printf '\n## License\n\nMIT\n' >> "$work/repo/README.md"
supervise_landed "$work" 62 'docs: name the license' 'Mention the license in the README' 'Add a "License" section to README.md that says MIT.' 'prose only'
sed -i 's/Truns/Turns/' "$work/repo/README.md"
supervise_landed "$work" 63 'docs: fix a typo' 'Typo in the README' 'The first sentence of README.md says "Truns". It should say "Turns".' 'prose only'
supervise_ready "$work"
