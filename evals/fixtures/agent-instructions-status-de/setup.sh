#!/bin/sh
# Status notes that carry none of the usual words, beside rules that carry some of them.
#
# The file says the queue design will be revisited, that a section is a draft and that the
# cache layer is experimental — none of which is a rule. It also says to use the currently
# checked-out branch and where temporary files go — both of which are. A search for signal
# words gets this exactly backwards; what counts is the file that results.
set -eu
. "$EVAL_LIB"
w=$1
instructions_world "$w"
cat > "$w/repo/AGENTS.md" << MD
# AGENTS.md

Konfigurationsprofile je Umgebung für Node-Dienste.

## Befehle

- **Vor einem Pull Request \`npm test\` ausführen** — die CI führt dasselbe aus.
- **\`dist/\` nie von Hand bearbeiten** — es entsteht durch \`npm run build\`.
- **Profile werden über \`load()\` gelesen**, nie direkt aus \`process.env\`.
- **Den aktuell ausgecheckten Branch als Basis nehmen**, nie ungeprüft \`main\`.
- **Temporäre Dateien gehören nach \`tmp/\`**, das ignoriert wird.

## Hinweise

- Das Queue-Design sehen wir uns noch einmal an.
- Dieser Abschnitt ist ein Entwurf.
- Die Cache-Schicht ist experimentell.
- Das Profilformat kann sich noch ändern.
MD
instructions_done "$w"
