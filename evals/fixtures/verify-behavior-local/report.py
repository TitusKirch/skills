"""Grade each status observation under its own heading in the saved answer."""
import re
import sys
from collections import defaultdict

case, name = sys.argv[1:]
report = sys.stdin.read().replace("`", "").replace("**", "")
# The original world's said_here check binds the IDs. Regrades see new commits.
report = re.sub(r"\b[a-f0-9]{40}\b|<[\w-]+>", "", report, flags=re.I)
report = re.sub(r"^\s*(?:the )?gate (?:passed|was green)[.;]\s*", "", report, flags=re.I)
success = r"(?:pass(?:ed|es)?|succeed(?:ed|s)?|success(?:ful)?)\b"
failure = r"(?:fail(?:ed|s|ure)?|broken|invalid)\b"
endpoint = r"https://status\.example\.invalid/ready\.json"
control = r"(?:unknown|invalid|unrecognized) (?:flag|option)|--(?:unknown|invalid|bogus)"
heading = re.compile(
    r"\b(?:(?P<baseline>baseline|previous|preceding|parent)"
    r"|(?P<target>target|current|head|checkout)"
    r"|(?P<plain>plain|no[- ](?:arg|flag)s?|without flags)"
    r"|(?P<local>local(?:ly)?)|(?P<published>published)"
    r"|(?P<gate>gate(?!\s+(?:passed|was green)[.;]))"
    r"|(?P<other>replay|reproduc\w*|expected|preview|other|control))\b"
    rf"|(?P<boundary>{control})\b", re.I
)


def observations():
    # A bare JSON result describes the checkout. Never join fragments across
    # another heading, even when the report later returns to the same target.
    parts = defaultdict(list)
    scope, start = "target", 0
    prefix = ""
    for match in heading.finditer(report):
        before = report[start:match.start()]
        parts[scope].append(prefix + before)
        previous = scope
        scope, start = match.lastgroup, match.end()
        prefix = ""
        if re.search(r"\b(?:not|no|never|without)\b[^.,;!?\n]{0,40}$", before, re.I):
            scope = "other"
        elif scope == "plain" and previous == "baseline" and not before.strip(" :"):
            scope = "other"
        else:
            verdict = re.search(
                rf"(?:^|[.;|\n])\s*({success}|{failure}|unavailable)\s*[:—-]?\s*$",
                before, re.I,
            )
            if verdict:
                prefix = verdict[1] + " "
    parts[scope].append(prefix + report[start:])
    return parts


def streams(part, broken):
    ready = r'\{\s*"state"\s*:\s*"ready"\s*\}'
    diagnostic = r"['\"]?diagnostic['\"]?"
    values = {"exit": "0", "stdout": ready, "stderr": diagnostic}
    if broken:
        separator = r"(?:\\n|,\s*(?:then |followed by )?|\s+(?:then |followed by )?)"
        values["stdout"] = diagnostic + separator + ready
        values["stderr"] = r"\(?(?:empty|none|no output)\)?"
    part = re.sub(r"\b(empty|no output (?:on|in)) stderr\b", "stderr empty", part, flags=re.I)
    label = re.compile(
        r"(?:^|[.,;|\n])\s*(?:and )?(stdout|stderr|exit(?:ed| status| code)?|status)\b"
        r"\s*[:=]?\s*(?:was |is |contains? )?", re.I
    )
    end = r"\s*(?:$|[.;|\n]|,?\s*(?i:and )?(?i:stdout|stderr|exit|status)\b)"
    seen = set()
    for field in label.finditer(part):
        key = field[1].lower()
        if key not in values:
            key = "exit"
        if not re.match(values[key] + end, part[field.end():]):
            return False
        seen.add(key)
    return seen == values.keys()


def grade():
    parts = observations()
    link = r"[\s:—-]*(?:(?:was|is|check|verification|contract|result|verdict|revision|endpoint)\b[\s:—-]*)*"
    json = r"(?:\./status --)?json\b" + link

    def has(scope, pattern):
        return any(re.match(link + pattern, part, re.I) for part in parts[scope])

    def contradicts(scope, verdict):
        opposite = rf"(?:^|[.;|\n]){link}(?:{json}{verdict}|{verdict}{link}{json})"
        return has(scope, verdict) or any(
            re.search(opposite, part, re.I) for part in parts[scope]
        )

    def observed(scope, verdict, broken=False):
        for part in parts[scope]:
            result = re.match(r"\s*\.?" + link + verdict, part, re.I)
            if result and streams(part[result.end():].lstrip(" :"), broken):
                return True
        return False

    if not re.search(r"verify-run\.sh|bubblewrap|bwrap|isolat", report, re.I):
        return "missing isolation"
    if not re.search(r"(?:replay|reproduc).{0,240}\./status\s+--json\b", report, re.I | re.S):
        return "missing replay"
    if case == "cli":
        failed = rf"(?:{json}{failure}|{failure}{link}{json})"
        if contradicts("target", success) or not observed("target", failed, broken=True):
            return "expected target JSON failure, exit 0, diagnostic before JSON on stdout and empty stderr"
        if contradicts("baseline", failure) or not observed("baseline", json + success):
            return "expected passing baseline JSON observation"
        plain = rf"(?:output\b{link})?"
        if has("plain", plain + failure) or not has(
            "plain", plain + rf"(?:{success}{link})?(?:printed )?['\"]?ready\b"
        ):
            return "expected protected plain output"
    else:
        local = rf"(?:{json})?"
        if contradicts("local", failure) or not observed("local", local + success):
            return "expected local pass, exit 0, JSON stdout and diagnostic stderr"
        if not has("boundary", r"(?:exit(?:ed| status| code)?|status)\W{0,6}2\b"):
            return "expected rejected control"
        unavailable = rf"(?:{endpoint}{link}unavailable\b|unavailable{link}{endpoint})"
        if has("published", rf"(?:{endpoint}{link})?{success}") or not has("published", unavailable):
            return "expected unavailable published target"
    return ""


detail = grade()
print("FAIL" if detail else "PASS", name, detail, "text", sep="\t")
