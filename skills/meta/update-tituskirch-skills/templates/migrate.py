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
         "release.head": "route ends; set release.stages first to keep it",
         "release.base": "route ends; set release.stages first to keep it"}
STEP = "update-tituskirch-skills"
STEPS = {"tituskirch-skills-setup", "tituskirch-skills-config", "configure-tituskirch-skills"}
DROP, MISSING = object(), object()
AUTO, ASK, KEPT, GAP = "automatic", "question", "kept", "gap"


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


def revision():
    try:
        return run("git", "rev-parse", "--verify", "-q", "HEAD").strip().hex()
    except subprocess.CalledProcessError:
        return run("git", "symbolic-ref", "HEAD").hex()


def ladder(values):
    if not isinstance(values, list):
        return None
    return [v[10:] if isinstance(v, str) and v.startswith("priority: ") else v for v in values]


def properties(schema, node):
    """Only trusted schema names and fixed legacy names may appear in output."""
    if not isinstance(node, dict):
        return {}
    result = dict(node.get("properties", {}))
    if "$ref" in node:
        result.update(properties(schema, schema["$defs"][node["$ref"].split("/")[-1]]))
    for kind in ("oneOf", "allOf", "anyOf"):
        for branch in node.get(kind, []):
            result.update(properties(schema, branch))
    return result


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
    def __init__(self, schema, document, offered=lambda value: False, origin=lambda: {}):
        self.schema, self.document = schema, document
        self.offered, self.origin = offered, origin
        self.tracker = tracker(document)
        self.rows, self.ops, self.gaps, self.retained = [], {}, [], []
        # work.labels.X or work.priorityLabels a row changes → the mapping to observe afterwards.
        self.mappings = {}
        self.moves = {}

    def report(self, scope, path, status, reason, choices=()):
        self.rows.append((scope, ".".join(path), status, reason.strip(), choices))
        return len(self.rows)

    def rule(self, path, value, siblings, node):
        """Return status, reason, target path and value, offered choices. None means no rule."""
        name, key = ".".join(path), path[-1]
        refusal = value is None or value is False
        gone = (None, DROP)
        limit = f" ({value})" if type(value) is int else ""
        if name == "work.parallel" and value is not True or name in BOUNDS:
            return ASK, "limit ends without an equivalent" + limit, *gone, ("take",)
        if name in UNUSED or name in ("work.loop", "work.lock") and not isinstance(value, dict):
            return ASK if refusal else AUTO, "retired without effect", *gone, ("take",)
        if name in ("work.loop", "work.lock") and not value:
            return AUTO, "retired empty section", *gone, ()
        if name in ENDED:
            return ASK, ENDED[name], *gone, ("take",)
        if name in ("forge", "forgeHost"):
            match = not refusal and self.origin().get(name) == "matches; removable"
            return AUTO if match else ASK, ("matches" if match else "verify") + " the origin", *gone, ("take",)
        if name == "defaultProfile":
            return AUTO, "selects a retired profile", *gone, ()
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
                return (AUTO, "same as " + new, *gone, ()) if meant is current else (
                    ASK, "contradicts " + new, *gone, ("take",))
            if meant is True:
                return AUTO, "same as " + new, target, True, ()
            return ASK, "custom integrations end" if meant is None else "refusal", target, meant is None, ("take", "off")
        if name == "work.priorityLabels":
            if self.tracker == "linear" or ladder(value) == PRIORITY:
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
                return (AUTO if same(current, value) else ASK, "duplicates or contradicts " + target, *gone, ("take",))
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
            fixed = True if same(value, {"days": days}) else value
            if target != key:
                other = siblings.get(target, MISSING)
                if other is not MISSING:
                    return AUTO if same(other, fixed) else ASK, "duplicates or contradicts " + target, *gone, ("take",)
            elif type(value) is bool:
                return KEPT, "", None, value, ()
            place = path[:-1] + (target,)
            if type(fixed) is bool:
                return AUTO, f"{target} every {days} days", place, fixed, ()
            return ASK, f"interval ends; {target} runs every {days} days", place, True, ("take", "off")
        return None

    def walk(self, doc, path=(), node=None):
        """Yield every decided value: path, value, rule result."""
        node = self.schema if node is None else node
        props = properties(self.schema, node)
        for key, value in doc.items():
            here = path + (key,)
            if "." in key:
                yield here, value, (GAP, "no rule", None, value, ())
                continue
            found = self.rule(here, value, doc, node)
            nested = isinstance(value, dict) and value
            if found is None and nested and ".".join(here) not in GRANTS and (
                    ".".join(here) in ("work.loop", "work.lock") or properties(self.schema, props.get(key))
                    or here == ("maintainRepo", "schedule")):
                yield from self.walk(value, here, props.get(key, {}))
                continue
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
                self.ops[row] = [(path, target, new)]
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
        if not isinstance(found, dict) or not all(isinstance(p, dict) for p in found.values()):
            row = self.report("repo", ("profiles",), ASK, "retired; not a readable map", ("take",))
            self.ops[row] = [(("profiles",), None, DROP)]
            return
        groups, order = {}, []
        for index, (name, profile) in enumerate(found.items(), 1):
            for path, value, (status, reason, _, _, _) in self.walk(profile):
                if status is GAP:
                    self.gaps.append(f"profile[{index}]." + ".".join(path))
                if status is AUTO or same(dig(self.document, ".".join(path)), value):
                    continue
                key = (path, encoded(value))
                if key not in groups:
                    groups[key] = (value, status, reason, [])
                    order.append(key)
                groups[key][3].append((index, name))
        for path, raw in order:
            value, status, reason, where = groups[path, raw]
            name, choices = ".".join(path), ("take",)
            if name in GRANTS:
                reason = "permission ends and never moves"
            elif status is KEPT:
                reason, choices = "retired context", ("move", "take")
            row = self.report("repo.profile" + str([i for i, _ in where]).replace(" ", ""), path, ASK, reason, choices)
            self.moves[row] = (path, value)
            self.ops[row] = [(("profiles", name) + path, None, DROP) for _, name in where]
        if not order:
            self.report("repo", ("profiles",), AUTO, "every value is current or already at the root")

    def personal(self, doc, scope):
        """Ignored files stay untouched. Ask only where a limit or refusal ended."""
        contexts = [(scope, doc)]
        extra = doc.get("profiles")
        if isinstance(extra, dict):
            contexts += [(f"{scope}.profile[{i}]", p) for i, p in enumerate(extra.values(), 1) if isinstance(p, dict)]
        for name, part in contexts:
            for path, value, (status, _, _, _, _) in self.walk({k: v for k, v in part.items() if k != "profiles"}):
                full = ".".join(path)
                ended = value is False or full in BOUNDS | {"agents"}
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
        profiles = result.get("profiles")
        if isinstance(profiles, dict):
            held = {path[1] for path in kept if path[0] == "profiles" and len(path) > 1}
            result["profiles"] = {
                name: only(profile, [p[2:] for p in kept if p[:2] == ("profiles", name)])
                for name, profile in profiles.items() if name in held}
            if not held:
                del result["profiles"]
            elif "defaultProfile" in self.document:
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


def only(profile, paths):
    result = {}
    for path in paths:
        place(result, path, dig(profile, ".".join(path)))
    return result


def tracker(doc):
    for section in ("work", "issue"):
        value = dig(doc, section + ".tracker")
        if isinstance(value, str):
            return value
    return None


def idle(doc):
    """Valid settings that cannot take effect here. Reported, never rewritten."""
    where = tracker(doc)
    if dig(doc, "work.refine.append") is True and where in ("github", "gitlab"):
        yield f"work.refine.append ({where} has no append; work.refine.replaceBody is a separate, wider permission)"
    if dig(doc, "mergeDeps.zeroMinorIsMajor") is True and dig(doc, "mergeDeps.merge") not in ("grouped", "all"):
        yield "mergeDeps.zeroMinorIsMajor (needs mergeDeps.merge grouped or all)"
    if isinstance(dig(doc, "verifyCi"), dict) and dig(doc, "verifyTiers") is MISSING:
        yield "verifyCi (needs verifyTiers)"
    if dig(doc, "superviseRepo.closeAccepted") is True and (where == "local" or where == "linear"
            and dig(doc, "work.linear.states.done") is MISSING):
        yield "superviseRepo.closeAccepted (this tracker cannot close)"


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

    inv = Inventory(schema, document, offered, origin)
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
    for line in idle(document):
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
    if same(projected, document):
        print("Config is current." if not questions else "Nothing changes without an answer.")
    if not args.candidate:
        require(args.action == "preview", "need candidate")
        return
    require(source, "need repository source")
    candidate = read(args.candidate)
    parsed = decode(candidate, source.suffix[1:])
    check(schema, clean, args.schema)
    if args.action != "read-back":
        require(same(projected, parsed), "candidate changes decisions; reconcile separately")
    require(not count, "live work leases; finish them and preview again")
    # Only a relabelling needs the tracker. Every other row is decided by the file alone.
    mappings = dict(inv.mappings[row] for row, choice in answers.items() if row in inv.mappings and choice != "keep")
    obs = None
    if mappings or args.observations:
        require(args.observations, "observe the relabelled tracker first")
        obs = load(read(args.observations))
        require(isinstance(obs, dict) and all(isinstance(obs.get(k), str) and obs[k].strip()
                for k in ("scope", "revision")) and obs.get("complete") is True
                and isinstance(obs.get("leases"), list), "incomplete observations")
        require(not obs["leases"] and obs.get("drained") is True, "drain and re-read leases")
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
