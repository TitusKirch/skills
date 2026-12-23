"""Run the rules of migrate.py on many documents at once. Every judgement stays in the test."""
import json
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import migrate  # noqa: E402

schema = json.load(open(sys.argv[2]))


def inventory(doc, records):
    found = migrate.Inventory(schema, doc, records, lambda: {"forge": "matches; removable"}, lambda: "main",
                              lambda key: {"source": "both"} if doc[key] == records.get(key) else None)
    found.visit()
    return found


def attempt(doc, found, answers, evidence):
    try:
        result = found.project(answers)[0]
        return [result, migrate.relabelled(doc, result)[0] if evidence else None]
    except SystemExit:
        return [None, None]


def judge(case):
    doc, records = case["doc"], case.get("records", {})
    gaps = list(migrate.Inventory(schema, doc, records).gaps())
    if gaps:
        return {"gaps": gaps}
    found = inventory(doc, records)
    alone = found.project({})[0]
    asked = [(number, choice) for number, row in enumerate(found.rows, 1) for choice in row[4]]
    return {"gaps": [], "rows": [row[:4] for row in found.rows], "alone": alone,
            "again": inventory(alone, records).project({})[0],
            "answered": [[*pick, *attempt(doc, found, dict([pick]), case.get("evidence"))] for pick in asked]}


print(json.dumps([judge(case) for case in json.load(sys.stdin)]))
