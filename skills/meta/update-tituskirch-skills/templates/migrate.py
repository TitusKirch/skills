"""Read-only setup migration. Keep tracker snapshots private and separate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

HERE = Path(__file__).absolute().parent
RESOLVER = HERE / "resolve-config.sh"
STEM = ".tituskirch-skills"
PRIORITY = ["urgent", "high", "medium", "low"]
LABELS = {
    "approved": "ai: approved", "implementing": "ai: implementing",
    "awaitingReview": "ai: awaiting review", "reviewing": "ai: reviewing",
    "changesRequested": "ai: changes requested", "escalated": "ai: escalated",
    "accepted": "ai: accepted", "blocked": "ai: blocked", "needsTriage": "needs triage",
    "refining": "ai: refining", "awaitingApproval": "ai: awaiting approval", "hold": "ai: hold",
}
ALIASES = dict(ready="approved", working="implementing", reviewRequested="awaitingReview",
               needsHuman="escalated", done="accepted")
INTEGRATIONS = {
    "grillWith": ("grilling", "grilling"),
    "work.resolveConflictsWith": ("work.resolveConflicts", "resolving-merge-conflicts"),
    "work.diagnoseWith": ("work.diagnosingBugs", "diagnosing-bugs"),
}
BOUNDS = {"pruneBranches.age", "work.concurrency", "work.review.maxRounds", "work.review.hardCap",
          "work.review.timeout", "work.loop.wait", "work.loop.maxWait",
          "work.lock.staleAfter"}
GRANTS = {"work.refine.append", "work.refine.replaceBody", "work.refine.scope",
          "trustedBots", "trust.refine", "trust.test", "release.promote", "mergeDeps.merge",
          "triageInbox.comment", "superviseRepo.closeAccepted", "work.review.githubLabelMirror",
          "work.review.hints.followUp"}
UNUSED = {"preset", "docs.preset", "docs.render", "work.parallel", "work.admission", "work.loop.mode"}
ENDED = {"attended": "use TITUSKIRCH_SKILLS_UNATTENDED=1 per run",
         "launcher": "T3 Code only",
         "agents": "limits and opt-outs end; record each one still wanted with the worker guard",
         "work.refine.scope": "permission ends",
         "release.head": "route ends", "release.base": "route ends"}
STEP = "update-tituskirch-skills"
BUSY = {"implementing", "working", "reviewing", "refining"}
STEPS = {"tituskirch-skills-setup", "tituskirch-skills-config", "configure-tituskirch-skills"}
SAME_DEFAULT = {"grilling", "resolveConflicts", "diagnosingBugs"}
DROP, MISSING = object(), object()
AUTO, ASK, KEPT, GAP, JOINED = "automatic", "question", "kept", "gap", "joined"


def require(ok, reason):
    if not ok:
        raise SystemExit("migration held: " + reason)


def run(*args, data=None):
    return subprocess.run(args, input=data, check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL).stdout


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError
    return result


def load(raw):
    value = json.loads(raw.decode("utf8"), object_pairs_hook=unique)
    encoded(value)  # Reject non-finite numbers.
    return value


def encoded(value):
    return json.dumps(value, sort_keys=True, allow_nan=False).encode()


def stamp(*parts):
    return hashlib.sha256(encoded(parts)).hexdigest()


def read(path):
    if not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError
    return path.read_bytes()


def decode(raw, ext):
    if ext == "json":
        load(raw)  # Check the source before conversion, including non-finite numbers.
    with tempfile.NamedTemporaryFile() as tmp:
        tmp.write(raw)
        tmp.flush()
        value = load(run("sh", RESOLVER, "--document", "--format", ext, tmp.name))
        if not isinstance(value, dict):
            raise ValueError
        return value


def files(stem):
    for ext in ("json", "yaml", "yml"):
        path = Path(f"{stem}.{ext}")
        try:
            path.lstat()
        except FileNotFoundError:
            continue
        yield path


def private():
    base = os.getenv("XDG_CONFIG_HOME") or os.path.join(os.getenv("HOME", ""), ".config")
    if os.path.isabs(base):
        yield "global", Path(base) / "tituskirch-skills/config"
    trees = run("git", "worktree", "list", "--porcelain", "-z").split(b"\0")
    if trees[1] != b"bare":
        yield "local", Path(os.fsdecode(trees[0][9:])) / (STEM + ".local")


def entries(parent):
    try:
        if parent.is_symlink():
            raise ValueError
        return list(parent.iterdir())
    except FileNotFoundError:
        return []


def leases(own=None):
    common = Path(os.fsdecode(run("git", "rev-parse", "--path-format=absolute",
                                  "--git-common-dir").rstrip(b"\n")))
    # Worktree directories can themselves contain unrelated *.lock files.
    base = common / "tituskirch-skills/work"
    dirs = [base, *(base / step for step in ("implement", "review", "refine"))]
    for verb in ("push", "gate"):
        dirs.extend(entries(base / verb))
    dirs.extend(p / "tituskirch-skills/work" for p in entries(common / "worktrees"))
    locks = [p for d in dirs for p in entries(d) if p.name.endswith(".lock")]
    if own:
        locks = [p for p in locks if f"run={own}" not in stamped(p / "owner")]
    return len(locks)


def stamped(path):
    try:
        return path.read_text(errors="replace").splitlines()
    except OSError:
        return []


def default_branch():
    try:
        return os.fsdecode(run("git", "symbolic-ref", "--short", "refs/remotes/origin/HEAD")).strip().partition("/")[2]
    except subprocess.CalledProcessError:
        return None


def claims(doc):
    """Issues of a committed local store that a run has claimed. None where only the tracker knows."""
    if doc.get("work") is False:
        return 0
    trees = run("git", "worktree", "list", "--porcelain", "-z").split(b"\0")
    if tracker(doc) != "local" or trees[1] == b"bare" or load(run("sh", RESOLVER, "--project")).get("mode") != "ordinary":
        return None
    main = Path(os.fsdecode(trees[0][9:]))
    named = [value for value in (dig(doc, "work.local.dir"), dig(doc, "issue.local.dir")) if isinstance(value, str)]
    store = main / (named + [".agents/issues"])[0]
    texts = [path.read_bytes() for path in entries(store) if re.match(r"\d+-.*\.md$", path.name)]
    # The main tree can be on another branch while the claim is on the base.
    base = dig(doc, "pr.base")
    base = base if isinstance(base, str) else default_branch()
    listed = subprocess.run(["git", "-C", main, "ls-tree", "-z", "--name-only", f"{base}:{store.relative_to(main)}"],
                            check=False, capture_output=True).stdout if base and main in store.parents else b""
    texts += [run("git", "-C", main, "show", f"{base}:{store.relative_to(main)}/{name}")
              for name in os.fsdecode(listed).split("\0") if re.match(r"\d+-.*\.md$", name)]
    return sum(state(text) in BUSY | {None} for text in texts)


def state(text):
    """The lifecycle key of one issue file, or None if it cannot be read."""
    head = re.match(rb"---\r?\n(.*?)\n---\s", text, re.S)
    found = re.findall(rb"^state:[ \t]*([\"']?)(\w*)\1[ \t]*\r?$", head[1], re.M) if head else []
    count = len(re.findall(rb"^state[ \t]*:", head[1], re.M)) if head else 0
    return None if not head or count != len(found) or count > 1 else found[0][1].decode() if found else ""


def revision():
    try:
        return run("git", "rev-parse", "--verify", "-q", "HEAD").strip().hex()
    except subprocess.CalledProcessError:
        return run("git", "symbolic-ref", "HEAD").hex()


def ladder(values):
    if not isinstance(values, list):
        return None
    return [v[10:] if isinstance(v, str) and v.startswith("priority: ") else v for v in values]


def variants(schema, node):
    """A schema node with everything it refers to."""
    if isinstance(node, dict):
        yield node
        if "$ref" in node:
            yield from variants(schema, schema["$defs"][node["$ref"].split("/")[-1]])
        for kind in ("oneOf", "allOf", "anyOf"):
            for branch in node.get(kind, []):
                yield from variants(schema, branch)


def properties(schema, node):
    """Only trusted schema names and fixed legacy names may appear in output."""
    return {key: value for part in variants(schema, node) for key, value in part.get("properties", {}).items()}


def strays(schema, value, node, path):
    """Names below a known key that its schema does not list, also inside lists."""
    if isinstance(value, list):
        items = next((part["items"] for part in variants(schema, node) if "items" in part), {})
        for index, item in enumerate(value):
            yield from strays(schema, item, items, path[:-1] + (f"{path[-1]}[{index}]",))
    elif isinstance(value, dict):
        props = properties(schema, node)
        for key, item in value.items():
            if key in props:
                yield from strays(schema, item, props[key], path + (key,))
            else:
                yield path + (key,)


def shown(name):
    """Repository key names are public. Escape anything that could forge output."""
    return name if re.fullmatch(r"[][\w$.,:-]+", name) else json.dumps(name)


def check(part, value, schema):
    """Validate against one part of the trusted schema."""
    run("jq", "-e", "-L", HERE, "--argjson", "part", json.dumps(part), "--slurpfile", "s", schema,
        'include "config-schema"; ($s | length) == 1 and valid($part; $s[0])', data=encoded(value))


def dig(doc, name):
    for key in name.split("."):
        if not isinstance(doc, dict) or key not in doc:
            return MISSING
        doc = doc[key]
    return doc


def same(a, b):
    return MISSING not in (a, b) and encoded(a) == encoded(b)


class Inventory:
    def __init__(self, schema, document, offered=lambda value: False, origin=lambda: {}, default=lambda: None):
        self.schema, self.document = schema, document
        self.offered, self.origin, self.default = offered, origin, default
        # Other keys a row decides with it, and the root setting its "move" writes. Both by path.
        self.also, self.route = {}, {}
        self.tracker = tracker(document)
        self.rows, self.ops, self.gaps, self.retained = [], {}, [], []
        # work.labels.X or work.priorityLabels a row changes → the mapping to observe afterwards.
        self.mappings = {}
        self.moves = {}

    def report(self, scope, path, status, reason, choices=()):
        self.rows.append((scope, ".".join(path), status, reason.strip(), choices))
        return len(self.rows)

    def rule(self, path, value, siblings, node):
        """Return status, reason, target path and value, offered choices. None means no rule.

        Automatic is a closed list of keys with exact values. Anything else about a known key is a question.
        """
        name, key = ".".join(path), path[-1]
        refusal = value is None or value is False
        gone = (None, DROP)
        limit = f" ({value})" if type(value) is int else ""
        if name == "work.parallel" and value is not True or name in BOUNDS:
            return ASK, "limit ends without an equivalent" + limit, *gone, ("take",)
        if name in UNUSED:
            return AUTO if value is True or isinstance(value, str) else ASK, "retired without effect", *gone, ("take",)
        if name in ("work.loop", "work.lock"):
            return (AUTO if value == {} else ASK, "retired section", *gone, ("take",)) if value == {} or not isinstance(
                value, dict) else None
        if name in ("release.head", "release.base"):
            head, base = siblings.get("head", dig(self.document, "pr.base")), siblings.get("base", self.default())
            if (isinstance(head, str) and isinstance(base, str) and "stages" not in siblings
                    and all(isinstance(siblings.get(end, ""), str) for end in ("head", "base"))):
                if key == "base" and "head" in siblings:
                    return JOINED, "decided with head", None, value, ()
                if key == "head" and "base" in siblings:
                    self.also[path] = [("release", "base")]
                stages = [head] if head == base else [head, base]
                self.route[path] = ("release", "stages"), stages
                return ASK, f"route ends; move writes release.stages {json.dumps(stages)}", *gone, ("move", "take")
        if name in ENDED:
            return ASK, ENDED[name], *gone, ("take",)
        if name in ("forge", "forgeHost"):
            match = not refusal and self.origin().get(name) == "matches; removable"
            return AUTO if match else ASK, ("matches" if match else "verify") + " the origin", *gone, ("take",)
        if name == "defaultProfile":
            return AUTO if isinstance(value, str) else ASK, "selects a retired profile", *gone, ("take",)
        if name == "syncTemplate" or name == "featuresOffered" and not self.offered(value):
            self.retained.append(path)
            return KEPT, "its owner moves it to the records file first", None, value, ()
        if name == "featuresOffered":
            return AUTO, "already in the records file", *gone, ()
        for old, (new, fixed) in INTEGRATIONS.items():
            if name not in (old, new) or name == new and type(value) is bool:
                continue
            target = tuple(new.split("."))
            current = siblings.get(target[-1], MISSING) if name == old else MISSING
            meant = True if value == fixed else False if refusal else None
            if current is not MISSING:
                same_now = meant is True and current is True
                return AUTO if same_now else ASK, ("same as " if same_now else "ends beside ") + new, *gone, ("take",)
            if meant is True:
                return AUTO, "same as " + new, target, True, ()
            return ASK, "custom integrations end" if meant is None else "refusal", target, meant is None, ("take", "off")
        if name == "work.priorityLabels":
            if self.tracker == "linear" and not refusal or ladder(value) == PRIORITY:
                return AUTO, "same as the fixed order", *gone, ()
            return ASK, "another order; relabel first", *gone, ("take",)
        if path[:-1] == ("work", "labels"):
            if key == "repo":
                valid = value is False or isinstance(value, str) and value
                return (KEPT, "", None, value, ()) if valid else (ASK, "invalid", *gone, ("take",))
            target = ALIASES.get(key, key)
            if target not in LABELS:
                return None
            if value is False and target == key:
                return KEPT, "opt-out", None, value, ()
            current = siblings.get(target, MISSING) if target != key else MISSING
            if current is not MISSING:
                return (AUTO if same(current, value) and not refusal else ASK, "duplicates or contradicts " + target,
                        *gone, ("take",))
            if value == LABELS[target]:
                return AUTO, "same as the default", *gone, ()
            if value is False:
                return ASK, "refusal; stays off as " + target, path[:-1] + (target,), False, ("take",)
            return ASK, f"custom label; relabel to {LABELS[target]} first", *gone, ("take",)
        if path[:-1] == ("maintainRepo", "schedule"):
            target = STEP if key in STEPS else key
            if target not in node.get("propertyNames", {}).get("enum", []):
                return None
            days = 7 if key in ("merge-deps", "update-deps") else 30
            place = path[:-1] + (target,)
            # Every spelling of one step is decided together.
            names = [other for other in siblings if (STEP if other in STEPS else other) == target]
            if key != names[0]:
                return JOINED, "decided with " + names[0], None, value, ()
            if len(names) > 1:
                self.also[path] = [path[:-1] + (other,) for other in names[1:]]
            fixed = {encoded(True if same(siblings[other], {"days": days}) else siblings[other]) for other in names}
            fixed = json.loads(fixed.pop()) if len(fixed) == 1 else MISSING
            if type(fixed) is not bool:
                reason = "former names disagree" if fixed is MISSING else "interval ends"
                return ASK, f"{reason}; {target} runs every {days} days", place, True, ("take", "off")
            if names == [target] and type(value) is bool:
                return KEPT, "", None, value, ()
            return AUTO, f"{target} every {days} days", place, fixed, ()
        return None

    def walk(self, doc, path=(), node=None):
        """Yield every decided value: path, value, rule result."""
        node = self.schema if node is None else node
        props = properties(self.schema, node)
        for key, value in doc.items():
            here, name = path + (key,), ".".join(path + (key,))
            if "." in key:
                yield here, value, (GAP, "no rule", None, value, ())
                continue
            found = self.rule(here, value, doc, node)
            nested = isinstance(value, dict) and value
            if found is None and nested and name not in GRANTS and (
                    name in ("work.loop", "work.lock") or properties(self.schema, props.get(key))
                    or here == ("maintainRepo", "schedule")):
                yield from self.walk(value, here, props.get(key, {}))
                continue
            # Below a schedule step only its former interval is known. Records belong to their owners.
            shape = props.get(key, {"properties": {"days": {}}} if path == ("maintainRepo", "schedule") else {})
            unknown = strays(self.schema, value, shape, here) if name != "agents" and (
                key in props or found and found[0] is not KEPT) else ()
            for stray in unknown:
                yield stray, value, (GAP, "no rule", None, value, ())
            if found is None and key in props:
                found = KEPT, "", None, value, ()
            yield here, value, found or (GAP, "no rule", None, value, ())

    def visit(self):
        for path, value, (status, reason, target, new, choices) in self.walk(
                {k: v for k, v in self.document.items() if k != "profiles"}):
            name = ".".join(path)
            if status is GAP:
                self.gaps.append(name)
            if status is KEPT and name in GRANTS and value is not False:
                reason = "permission: revalidate the pushed scope"
            changes = status in (AUTO, ASK)
            if changes:
                reason += " → " + ("removed" if new is DROP else f"{'.'.join(target)}: {json.dumps(new)}")
            row = self.report("repo", path, status, reason, choices)
            if changes:
                self.ops[row] = [(path, target, new)] + [(other, None, DROP) for other in self.also.get(path, ())]
            if path in self.route:
                self.moves[row] = self.route[path]
            if status is ASK and name.startswith("work.") and (path[:-1] == ("work", "labels") or name == "work.priorityLabels"):
                label = "work.labels." + ALIASES.get(path[-1], path[-1])
                if name == "work.priorityLabels":
                    self.mappings[row] = (name, PRIORITY)
                elif label != "work.labels.repo" and value is not False:
                    self.mappings[row] = (label, dig(self.document, label) and LABELS[label[12:]])
        self.profiles()

    def profiles(self):
        found = self.document.get("profiles", MISSING)
        if found is MISSING:
            return
        if found is None or found is False:
            row = self.report("repo", ("profiles",), ASK, "refusal", ("take",))
            self.ops[row] = [(("profiles",), None, DROP)]
            return
        if not isinstance(found, dict):
            self.gaps.append("profiles")
            return
        groups, order = {}, []
        for index, (name, profile) in enumerate(found.items(), 1):
            if profile is None or profile is False:
                row = self.report(f"repo.profile[{index}]", ("profiles",), ASK, "refusal", ("take",))
                self.ops[row] = [(("profiles", name), None, DROP)]
                continue
            if not isinstance(profile, dict):
                self.gaps.append(f"profile[{index}]")
                continue
            self.also, self.route, self.tracker = {}, {}, tracker(profile) or tracker(self.document)
            for path, value, (status, reason, target, new, _) in self.walk(profile):
                if status is GAP:
                    self.gaps.append(f"profile[{index}]." + ".".join(path))
                    continue
                paths, route = [path, *self.also.get(path, ())], self.route.get(path)
                known = all(same(dig(self.document, ".".join(old)), dig(profile, ".".join(old))) for old in paths)
                if status is AUTO and new is not DROP:
                    # The value lives on under its current name, so it is compared and moved like any other.
                    path, value, current = target, new, dig(self.document, ".".join(target))
                    known = known or same(current, new) or current is MISSING and target[-1] in SAME_DEFAULT
                    status = KEPT
                elif paths[1:]:
                    value = [dig(profile, ".".join(old)) for old in paths]
                if known or status in (AUTO, JOINED):
                    continue
                key = (path, encoded(value))
                if key not in groups:
                    groups[key] = ((path, value) if status is KEPT else route, status, reason, [], [])
                    order.append(key)
                groups[key][3].append(index)
                groups[key][4].extend(("profiles", name) + old for old in paths)
        self.tracker = tracker(self.document)
        for path, raw in order:
            move, status, reason, where, paths = groups[path, raw]
            if ".".join(path) in GRANTS:
                move, reason = None, "permission ends and never moves"
            elif status is KEPT:
                reason = "retired context"
            row = self.report("repo.profile" + str(where).replace(" ", ""), path, ASK, reason,
                              ("move", "take") if move else ("take",))
            self.moves[row] = move
            self.ops[row] = [(old, None, DROP) for old in paths]
        if not any(status is ASK and scope.startswith("repo.profile") for scope, _, status, _, _ in self.rows):
            self.report("repo", ("profiles",), AUTO, "every value is current or already at the root")

    def personal(self, doc, scope):
        """Ignored files stay untouched. Ask only where a limit or refusal ended."""
        contexts = [(scope, doc)]
        extra = doc.get("profiles")
        if isinstance(extra, dict):
            contexts += [(f"{scope}.profile[{i}]", p) for i, p in enumerate(extra.values(), 1)]
        for name, part in contexts:
            if not isinstance(part, dict):
                self.report(name, ("profiles",), ASK, "limit or refusal ended with this file", ("take",))
                continue
            for path, value, (status, _, _, _, _) in self.walk({k: v for k, v in part.items() if k != "profiles"}):
                full = ".".join(path)
                ended = value is None or value is False or full in BOUNDS | {"agents"}
                if status is GAP:
                    path = path[:-1] + ("[redacted]",)
                if ended and not same(dig(self.document, full), value):
                    self.report(name, path, ASK, "limit or refusal ended with this file", ("take",))
                else:
                    self.report(name, path, "inert", "permission ends; no transfer" if full in GRANTS else "")

    def project(self, answers):
        """Apply automatic rows and answered questions. Other questions keep their key."""
        result, writes, touched = json.loads(encoded(self.document)), {}, set()
        kept = []
        for row, ops in self.ops.items():
            answer = answers.get(row)
            if self.rows[row - 1][2] is ASK and answer in (None, "keep"):
                kept += [path for path, _, _ in ops]
                continue
            for path, target, new in ops:
                remove(result, path)
                touched.add(path)
                if new is not DROP:
                    put(writes, target, False if answer == "off" else new)
            if answer == "move":
                put(writes, *self.moves[row])
        for path, value in writes.items():
            place(result, path, value)
        # An open question keeps its whole map, except for what was answered.
        if not any(path[0] == "profiles" for path in kept):
            result.pop("profiles", None)
        elif isinstance(self.document.get("defaultProfile"), str):
            result["defaultProfile"] = self.document["defaultProfile"]
        clean = json.loads(encoded(result))
        for path in kept + self.retained + ([("profiles",), ("defaultProfile",)] if "profiles" in result else []):
            remove(clean, path)
        return result, clean


def put(writes, path, value):
    require(path not in writes or same(writes[path], value), "two answers set " + ".".join(path))
    writes[path] = value


def place(doc, path, value):
    for key in path[:-1]:
        doc = doc.setdefault(key, {})
        require(isinstance(doc, dict), "cannot set " + ".".join(path))
    doc[path[-1]] = value


def remove(doc, path):
    """Drop a key and every section this empties."""
    if isinstance(doc, dict) and path[0] in doc:
        if len(path) > 1:
            remove(doc[path[0]], path[1:])
        if len(path) == 1 or doc[path[0]] == {}:
            del doc[path[0]]


def tracker(doc):
    for section in ("work", "issue"):
        value = dig(doc, section + ".tracker")
        if isinstance(value, str):
            return value
    return None


def idle(doc, default):
    """Valid settings that cannot take effect here. Reported, never rewritten."""
    where = tracker(doc)
    on = lambda name: dig(doc, name) not in (MISSING, None, False)
    off = lambda *names: any(dig(doc, name) is False for name in names)
    if on("work.refine.append") and where in ("github", "gitlab"):
        yield f"work.refine.append ({where} has no append; work.refine.replaceBody is a separate, wider permission)"
    if on("mergeDeps.zeroMinorIsMajor") and dig(doc, "mergeDeps.merge") not in ("grouped", "all"):
        yield "mergeDeps.zeroMinorIsMajor (needs mergeDeps.merge grouped or all)"
    if on("verifyCi") and (not on("verifyTiers") or str(dig(doc, "work.branch")).startswith("branch:")):
        yield "verifyCi (needs verifyTiers and worktree requests)"
    if on("superviseRepo.closeAccepted") and (where == "local" or off("work", "superviseRepo.review")
            or where == "linear" and not on("work.linear.states.done")):
        yield "superviseRepo.closeAccepted (needs enabled work and review, and a tracker that can close)"
    stages = dig(doc, "release.stages")
    if on("release.promote") and (len(stages) < 2 if isinstance(stages, list)
                                  else not on("pr.base") or dig(doc, "pr.base") == default):
        yield "release.promote (the release chain has no promotion edge)"


def mapping(source, ref):
    """Private, exact project-only inputs to the tracker comparison, never grants."""
    run("sh", HERE / "check-dependencies.sh", HERE.parent)
    if source != "--mapping-candidate":
        os.environ.update(GIT_NO_REPLACE_OBJECTS="1", GIT_NO_LAZY_FETCH="1")
        rev = run("git", "rev-parse", "--verify", "--end-of-options",
                  ref + "^{commit}").decode().strip()
        cfg = load(run("sh", RESOLVER, "--document", "--revision", rev) or b"{}")
        layer = "repo"
    else:
        path = Path(ref)
        ext = path.suffix[1:]
        require(path.is_absolute() and ext in ("json", "yaml", "yml"), "pin candidate path and format")
        raw = read(path)
        cfg = decode(raw, ext)
        rev, layer = stamp(ext, raw.hex()), "candidate"
    values, keys = {}, []

    def collect(value, path):
        if isinstance(value, dict):
            for name, child in value.items():
                collect(child, path + [name])
        else:
            keys.append({"path": path, "layer": layer})

    for name in ("work", "issue"):
        if name in cfg:
            section = cfg[name]
            require(section is False or isinstance(section, dict), "invalid tracker section")
            values[name] = False if section is False else {
                k: section[k] for k in ("tracker", "labels", "priorityLabels", "linear", "local")
                if k in section}
            collect(values[name], [name])
    rules = "legacy" if source == "--mapping-revision" else "canonical"
    print(json.dumps({"config": values, "explain": {"revision": rev, "keys": keys, "rules": rules}}))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["preview", "confirm", "read-back"])
    parser.add_argument("schema", type=Path)
    parser.add_argument("candidate", type=Path, nargs="?")
    parser.add_argument("token", nargs="?")
    parser.add_argument("--answers", type=Path)
    parser.add_argument("--observations", type=Path)
    parser.add_argument("--run", help="ignore the locks this run holds")
    parser.add_argument("--claims", type=int, help="active claims read from the tracker, required unless it is local")
    args = parser.parse_args()
    root = Path(os.fsdecode(run("git", "rev-parse", "--show-toplevel").rstrip(b"\n")))
    schema = load(read(args.schema))
    require(isinstance(schema, dict) and "properties" in schema, "missing schema inventory")
    runtime = run("sh", HERE / "check-dependencies.sh", HERE.parent)
    profile = os.environ.pop("TITUSKIRCH_SKILLS_PROFILE", None)
    paths = list(files(root / STEM))
    require(len(paths) <= 1, "conflicting project files")
    source = paths[0] if paths else None
    raw = read(source) if source else b"{}"
    document = decode(raw, source.suffix[1:] if source else "json")
    records = root / (STEM + ".records.json")
    history = read(records) if os.path.lexists(records) else None

    def offered(value):
        """The records file already holds the same valid offer."""
        try:
            check(schema["$defs"]["featureOfferRecord"], value, args.schema)
            return same(load(history or b"{}").get("featuresOffered", MISSING), value)
        except (ValueError, AttributeError, KeyError, subprocess.CalledProcessError):
            return False

    def origin():
        """Judge forge settings by the resolver's verified destination."""
        try:
            head = load(run("sh", RESOLVER, "--document", "--revision", "HEAD", "--repo", root) or b"{}")
            legacy = load(run("sh", RESOLVER, "--forge", "--repo", root))["legacy"]
            return {row["key"]: row["status"] for row in legacy if same(dig(head, row["key"]), dig(document, row["key"]))}
        except (ValueError, KeyError, TypeError, subprocess.CalledProcessError):
            return {}

    inv = Inventory(schema, document, offered, origin, default_branch)
    if profile:
        print("Unset TITUSKIRCH_SKILLS_PROFILE before cutover.")
    inv.visit()
    inv.origin = dict
    personal = [stamp(profile)]
    for layer, stem in private():
        for i, path in enumerate(files(stem), 1):
            scope = f"{layer}[{i}]"
            try:
                content = read(path)
                personal.append(stamp(str(path), content.hex()))
                inv.personal(decode(content, path.suffix[1:]), scope)
            except (OSError, ValueError, subprocess.CalledProcessError):
                inv.report(scope, ("[redacted]",), "inert", "unreadable")
    count = leases(args.run)
    require(list(files(root / STEM)) == paths and (not source or read(source) == raw),
            "project changed during inventory")
    for number, (scope, path, status, reason, choices) in enumerate(inv.rows, 1):
        options = " [" + "|".join(choices + ("keep",)) + "]" if status is ASK else ""
        print(f"{number} {scope} {shown(path)} {status} {reason}".rstrip() + options)
    for line in idle(document, default_branch()):
        print("No effect:", line)
    print("Local lease records:", count)
    questions = [n for n, row in enumerate(inv.rows, 1) if row[2] is ASK]
    print("Questions:", questions)
    require(not inv.gaps, "no migration rule for " + ", ".join(map(shown, inv.gaps)) + "; leave this config unchanged")
    answers = {}
    if args.answers and args.action != "read-back":  # Rows are gone once written.
        given = load(read(args.answers))
        require(isinstance(given, dict), "answers must map rows to choices")
        for key, choice in given.items():
            row = int(key)
            require(row in questions and choice in inv.rows[row - 1][4] + ("keep",), "unknown answer")
            answers[row] = choice
    projected, clean = inv.project(answers)
    try:
        check(schema, clean, args.schema)
    except subprocess.CalledProcessError:
        require(False, "a kept value does not match the schema; leave this config unchanged")
    if same(projected, document):
        print("Config is current." if not questions else "Nothing changes without an answer.")
    if not args.candidate:
        require(args.action == "preview", "need candidate")
        return
    require(source, "need repository source")
    candidate = read(args.candidate)
    parsed = decode(candidate, source.suffix[1:])
    if args.action != "read-back":
        require(same(projected, parsed), "candidate changes decisions; reconcile separately")
        # A finished lock proves little. The claim itself says whether somebody works by the old config.
        found = claims(document)
        require(found is not None or args.claims is not None, "read the active claims of the tracker and pass --claims")
        require(not found and not args.claims, "active claims or unreadable issues; finish them and preview again")
    require(not count, "live work leases; finish them and preview again")
    # Only a relabelling needs the tracker. Every other row is decided by the file alone.
    mappings = dict(inv.mappings[row] for row, choice in answers.items() if row in inv.mappings and choice != "keep")
    obs = None
    if mappings or args.observations:
        require(args.observations, "observe the relabelled tracker first")
        obs = load(read(args.observations))
        require(isinstance(obs, dict) and all(isinstance(obs.get(k), str) and obs[k].strip()
                for k in ("scope", "revision")) and obs.get("complete") is True, "incomplete observations")
        seen = obs.get("mappings")
        if isinstance(seen, dict) and "work.priorityLabels" in seen:
            seen = {**seen, "work.priorityLabels": ladder(seen["work.priorityLabels"])}
        require(args.action == "read-back" or same(seen, mappings), "re-read the relabelled mappings")
    context = stamp(str(source), revision(), source.stat().st_mode, schema, runtime.hex(), personal, obs,
                    candidate.hex(), history.hex() if history is not None else None)
    if args.action == "read-back":
        require(raw == candidate and args.token == context, "read-back drift; preserve both copies")
        require(encoded(load(run("sh", RESOLVER, "--document", "--repo", root))) == encoded(parsed),
                "worktree read-back mismatch")
        print("Verified worktree. Recheck pushed revision separately.")
        return
    token = stamp(context, raw.hex(), source.stat().st_ino, sorted(answers.items()))
    if args.action == "preview":
        print("Confirm:", token)
    else:
        decided = any(choice != "keep" for choice in answers.values())
        require(not profile and (not decided or os.getenv("TITUSKIRCH_SKILLS_UNATTENDED", "0") == "0"),
                "operator required")
        require(args.token == token, "preview changed; confirm again")
        print("Read-back:", context)


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] in ("--mapping-revision", "--mapping-candidate", "--mapping-read-back"):
            mapping(*sys.argv[1:])
        elif sys.argv[1:] == ["--check-json"]:
            load(sys.stdin.buffer.read())
        else:
            main()
    except (OSError, ValueError, KeyError, IndexError, TypeError, RecursionError, subprocess.CalledProcessError):
        raise SystemExit("migration held: check installation, schema and input privately") from None
