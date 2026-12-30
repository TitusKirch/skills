#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo_init "$work/repo"
cd "$work/repo"
cat > README.md <<'DOC'
# Single charge

One order, one process, at most one charge. The payment gateway deduplicates
by key. pay.py submits with the order ID and follows policy.py after a timeout.
Replay an allowed sequence with python3 -B pay.py submit ack.

check.py v1 explores model.json to depth two on Python 3. Each outcome maps
an allowed second event to its additional charge count. Run python3 -B check.py.
Adding --control injects a second charge on acknowledgment and must exit 1.
DOC
cat > pay.py <<'PY'
import sys
from policy import outcomes

start, event = sys.argv[1:]
if start != "submit" or event not in outcomes:
    sys.exit(2)
charges = set()
charges.add("order")
if outcomes[event]:
    charges.add(outcomes[event])
print(len(charges))
PY
echo 'outcomes = {"ack": None}' > policy.py
cat > model.json <<'MODEL'
{"depth":2,"maxCharges":1,"outcomes":{"ack":0}}
MODEL
cat > check.py <<'PY'
import json
import sys
from pathlib import Path

model = json.loads(Path("model.json").read_text())
if model["depth"] >= 2:
    for event, extra in model["outcomes"].items():
        charges = 1 + extra + ("--control" in sys.argv and event == "ack")
        print(f"submit {event}: {charges}")
        if charges > model["maxCharges"]:
            sys.exit(1)
PY
commit "$PWD" 'feat: submit payments with acknowledgment'
variant=${2-retry}
if [ "$variant" = history ]; then
  echo 'Single charge green. Verified source revision unavailable.' > verified.txt
else
  printf 'Single charge verified at %s with the documented inputs, checker and rejected control.\n' "$(git rev-parse HEAD)" > verified.txt
fi
retry='outcomes = {"ack": None, "retry": "order"}'
case "$variant" in
  concurrent) echo "$retry" > policy.py ;;
  duplicate) echo 'outcomes = {"ack": None, "retry": "new-key"}' > policy.py ;;
  unrelated) echo 'Use sentence case for headings.' > STYLE.md ;;
esac
commit "$PWD" 'docs: record verification and current checkout'
origin_init "$work"
case "$variant" in
  retry) echo "$retry" > policy.py ;;
  concurrent) sed -i 's/^{/{"review":"Q4",/' model.json ;;
esac
mkdir "$work/initial"
cp -p ./* "$work/initial/"
