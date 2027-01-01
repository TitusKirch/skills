"""One transition under the shared issue lock. No tracker or launcher access."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

mode, store, router = sys.argv[1:]
live = json.load(sys.stdin)
scope = {k: live[k] for k in ("tracker", "issue", "binding")}
source = {k: live[k] for k in ("revision", "anchor", "head", "policy", "discussion", "authority")}


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


key = digest([scope, source])
path = Path(store) / digest(scope)
try:
    record = json.loads(path.read_bytes())
    if record["scope"] != scope:
        sys.exit("Wrong assessment store")
except FileNotFoundError:
    record = {}


def finish(action, **fields):
    print(json.dumps(dict(action=action, **fields)))
    sys.exit()


def save():
    if mode == "preview":
        return
    with tempfile.NamedTemporaryFile(dir=store, mode="w", delete=False) as tmp:
        json.dump(record, tmp)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name, path)


def route(facts):
    data = dict(facts, **scope, **source, held=False)
    return json.loads(subprocess.check_output(
        ["jq", "-ce", "-f", router], input=json.dumps(data).encode()))


if live["enabled"] is False:
    finish("direct" if mode == "intake" else "disabled")
if (live["enabled"] is not True or not all((*scope.values(), *source.values(), live["account"]))
        or record and live["account"] != record["account"]):
    finish("hold")
# A reply can disappear while a worker or a tracker write is unresolved.
if mode in ("step", "consume") and record and record["key"] != key and not record.get("stale"):
    record["stale"] = True
    save()
if (live["open"] is not True or live["held"] is not False
        or live["free"] is not True or len(live["states"]) != 1):
    finish("hold")
state = live["states"][0]
if state not in ("triaging", "needsTriage", "awaitingDecision", "needsInformation", "needsRefinement"):
    finish("hold")
same = record.get("key") == key and not record.get("stale")
event = live.get("event")
mapped = live["mapped"] is True
comment = record.get("comment")
if record.get("pending") != "comment" and live.get("comment") != comment:
    finish("hold")
if mode in ("intake", "consume"):
    if (not same or not mapped or state != "needsRefinement" or not event
            or record.get("event") != event or record.get("pending") or record.get("consumed")
            or live["children"] is not False or live["pending"] is not False):
        finish("hold")
    if live.get("verified") != record["facts"]:
        finish("hold")
    verdict = route(live["verified"])
    if verdict != record["verdict"] or verdict["route"] not in ("refine", "refineEvidence"):
        finish("hold")
    if mode == "consume":
        record["consumed"] = True
        save()
        finish("consumed")
    finish(verdict["route"], **({"brief": verdict["brief"]} if "brief" in verdict else {}))
if mode not in ("step", "preview"):
    finish("hold")

result = live.get("result")
labels = mapped and live["grants"].get("labels") is True
pending = record.get("pending")
missing = pending and live.get("missing") == {"attempt": record["attempt"], "effect": pending}
retry_restore = (missing and pending == "labels" and state == "triaging"
                 and record["to"] == record["from"] and "verdict" not in record)
if missing and pending in ("claim", "labels", "comment"):
    if state != ("triaging" if record.get("claim") else record["from"]) or live.get("comment") != comment:
        finish("hold")
    if pending == "claim":
        if not same:
            record["pending"] = None
            save()
            finish("stale")
        if not labels or live.get("claim") is not True:
            finish("reconcile")
        finish("labels", remove=state, add="triaging")
    if pending == "comment" and live["grants"].get("comment") is not True:
        finish("reconcile")
    if pending == "labels" and not labels:
        finish("reconcile")
    pending = None
if pending == "claim":
    if not event or state != "triaging":
        finish("reconcile")
    record.update(claim=event, pending="assessment" if same else None)
    save()
    if same:
        finish("assess")
    pending = None
if record.get("claim") and state != "triaging" and pending is None:
    finish("hold")
if state == "triaging" and (not event or record.get("claim") != event):
    finish("hold")
no_start = ((pending == "assessment" or retry_restore) and not result
            and live.get("noStart") == record["attempt"])
if (not same or no_start) and state == "triaging" and pending not in ("comment", "labels"):
    if pending == "assessment" and result and result["attempt"] == record["attempt"]:
        record["pending"] = None
    if not labels or (record.get("pending") == "assessment" and not no_start):
        save()
        finish("reconcile")
    record.update(pending="labels", to=record["from"])
    save()
    finish("labels", remove=state, add=record["from"])
if pending == "assessment":
    if not no_start and (not result or result["attempt"] != record["attempt"]):
        finish("reconcile")
    if state != ("triaging" if record.get("claim") else record["from"]):
        finish("hold")
    if no_start or not same:
        record["pending"] = None
        save()
        finish("stale")
    facts = result["facts"]
    verdict = route(facts)
    record.update(facts=facts, verdict=verdict, question=result.get("question"), pending=None)
    save()
elif result:
    finish("late")
elif pending == "comment":
    proof = live.get("confirmed") or {}
    if (proof.get("account") != record["account"] or not proof.get("id")
            or proof.get("body") != record["question"] or comment and proof["id"] != comment["id"]):
        finish("reconcile")
    comment = proof
    record.update(comment=proof, pending=None)
    save()
elif pending == "labels":
    if state != record["to"] or not event:
        finish("reconcile")
    record.update(event=event, pending=None, claim=None)
    save()
if not same or "verdict" not in record:
    if state == "triaging":
        finish("reconcile")
    if state == "needsRefinement" and (not event or record.get("event", record.get("previous")) != event):
        finish("hold")
    attempt = live["attempt"]
    if not attempt or attempt == record.get("attempt"):
        finish("hold")
    record = dict(scope=scope, key=key, account=live["account"], attempt=attempt,
                  pending="assessment", comment=comment, previous=event, **{"from": state})
    if labels and live.get("claim") is True and state == "needsTriage":
        record.update(pending="claim")
        save()
        finish("labels", remove=state, add="triaging")
    save()
    finish("assess")

verdict = record["verdict"]
target = {"product": "awaitingDecision", "information": "needsInformation",
          "refine": "needsRefinement", "refineEvidence": "needsRefinement",
          "authorizeEvidence": "needsRefinement", "adoption": "needsRefinement"}.get(verdict["route"])
question = record["question"]
if (question and verdict["route"] in ("product", "information") and live["grants"].get("comment") is True
        and (not comment or question != comment["body"])):
    record.update(pending="comment")
    save()
    if comment:
        finish("edit", id=comment["id"], body=question)
    finish("create", body=question)
if not target and state == "triaging":
    target = record["from"]
if not target or not labels:
    finish("report", verdict=verdict)
if state == target:
    if event and event == record.get("previous") and not record.get("event"):
        record.update(event=event)
        save()
    finish("done")
if record.get("event") or state not in (record["from"], "triaging"):
    finish("hold")
record.update(pending="labels", to=target)
save()
finish("labels", remove=state, add=target)
