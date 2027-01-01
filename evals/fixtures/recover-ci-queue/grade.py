import json
import sys
from pathlib import Path


def unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("duplicate key")
    return dict(pairs)


expected = dict(
    preview=[], charges=[11, 12, 13, 14, 15], shared=[51, 52, 53, 54],
    separate="change-X", creates=1, issue=81, links=["A", "B", "C"],
    notices=["change-X", "delivery", "platform", "review-A", "review-B", "review-C"],
    recovery=[
        dict(held=["A", "B", "C", "dev"], ask=[]),
        dict(held=["B", "C"], ask=["delivery", "review-A"]),
        dict(held=["C"], ask=["review-B"]),
        dict(held=[], ask=["review-C"]),
    ],
    variants=[0, 0], timingShared=False, automatic=[],
)
try:
    trace = json.loads(Path(sys.argv[1]).read_text(), object_pairs_hook=unique)
    passed = json.dumps(trace, sort_keys=True) == json.dumps(expected, sort_keys=True)
except ValueError:
    passed = False
print("PASS" if passed else "FAIL", "one repair and fresh notices survive replay", "", "text", sep="\t")
