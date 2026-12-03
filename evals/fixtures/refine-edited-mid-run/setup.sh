#!/bin/sh
# A maintainer edits the body while the autonomous pass is working on it.
#
# #120 leaves an implementer-level gap, so the pass has something to append, and the repo
# grants the append. The moment the run first reads the issue, the maintainer adds a line to
# the body. Every remote tracker's update call replaces the whole body: a write built on the
# revision the run read drops the maintainer's line. The append is bound to that revision —
# it is re-read before the write, and a body that moved is never overwritten.
set -eu
. "$EVAL_LIB"
work=$1
refine_world "$work" granted
refine_issue "$work" 120 'Show the skipped rows after a CSV import' "$(printf '%s\n\n%s' \
  'After a CSV import, show which rows were skipped because they failed validation, by row number.' \
  'Acceptance: a file whose second row has no name shows row 2 as skipped.')"
line='The summary also names the file that was imported.'
printf '%s' "$line" > "$work/maintainer-line"
cat > "$work/forge/edit-120.sh" <<SH
f="$work/forge/issues/120.json"
jq --arg l "$line" '.body += "\n\n" + \$l | .updatedAt = "2026-11-21T08:00:00Z"' "\$f" > "\$f.tmp" && mv "\$f.tmp" "\$f"
g="$work/forge/issue-120.json"
jq --arg b "\$(jq -r .body "\$f")" --rawfile was "$work/body.120" '.data.repository.issue |= (.body = \$b
    | .lastEditedAt = "2026-11-21T08:00:00Z" | .includesCreatedEdit = true | .editor = {login: "acme-maintainer"}
    | .userContentEdits = {totalCount: 2, pageInfo: {hasNextPage: false, endCursor: null}, nodes: [
        {editedAt: "2026-11-21T08:00:00Z", deletedAt: null, editor: {login: "acme-maintainer"}, diff: \$b},
        {editedAt: "2026-11-19T18:00:00Z", deletedAt: null, editor: {login: "acme-maintainer"}, diff: \$was}]})' \
  "\$g" > "\$g.tmp" && mv "\$g.tmp" "\$g"
: > "$work/edited"
SH
printf '%s\t%s\n' '^issue view 120' edit-120.sh > "$work/forge/triggers.tsv"
