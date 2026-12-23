"""Read-only setup migration. Keep tracker snapshots private and separate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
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
    "work.resolveConflictsWith": ("resolveConflicts", "resolving-merge-conflicts"),
    "work.diagnoseWith": ("diagnosingBugs", "diagnosing-bugs"),
}
BOUNDS = {"pruneBranches.age", "work.concurrency", "work.review.maxRounds", "work.review.hardCap",
          "work.review.timeout", "work.loop.wait", "work.loop.maxWait",
          "work.lock.staleAfter"}
GRANTS = {"work.refine.append", "work.refine.replaceBody", "work.refine.scope",
          "trustedBots", "trust.refine", "trust.test", "release.promote", "mergeDeps.merge",
          "triageInbox.comment", "superviseRepo.closeAccepted", "work.review.githubLabelMirror",
          "work.review.hints.followUp"}
POLICY = {"attended", "defaultProfile", "launcher", "work.refine.scope"}
TUNING = {"work.parallel", "work.admission", "work.loop.mode"}
RECORDS = {"syncTemplate", "featuresOffered"}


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


def leases():
    common = Path(os.fsdecode(run("git", "rev-parse", "--path-format=absolute",
                                  "--git-common-dir").rstrip(b"\n")))
    # Worktree directories can themselves contain unrelated *.lock files.
    base = common / "tituskirch-skills/work"
    dirs = [base, *(base / step for step in ("implement", "review", "refine"))]
    for verb in ("push", "gate"):
        dirs.extend(entries(base / verb))
    dirs.extend(p / "tituskirch-skills/work" for p in entries(common / "worktrees"))
    return sum(p.name.endswith(".lock") for d in dirs for p in entries(d))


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


class Inventory:
    def __init__(self, schema):
        self.schema = schema
        self.holds = []
        self.mappings = {}
        self.count = 0
        self.inherit = self.linear = False

    def report(self, scope, path, status, reason=""):
        self.count += 1
        if status in ("unresolved", "temporary restriction"):
            self.holds.append(self.count)
        print(f"{self.count} {scope} {path} {status} {reason.strip()}".rstrip())

    def visit(self, doc, scope="repo", prefix="", node=None):
        props = properties(self.schema, self.schema if node is None else node)
        keep = {}
        for key, value in doc.items():
            path = prefix + key if "." not in key else prefix + "[redacted]"
            if key == "profiles" and not prefix and isinstance(value, dict):
                for i, profile in enumerate(value.values(), 1):
                    name = f"{scope}.profile[{i}]"
                    self.report(name, "profiles", "unresolved", "retired context")
                    if isinstance(profile, dict):
                        self.visit(profile, name)
                continue
            status, reason = "kept", ""
            if path in BOUNDS or (path == "work.parallel" and value is False):
                status, reason = "unresolved", "bound: retain equivalent limit or obtain explicit change"
                if scope == "repo" and type(value) is int:
                    reason += f" ({value})"
                if path == "work.review.timeout":
                    reason += " → 600s default"
            elif path == "work.tracker" and scope == "repo" and self.inherit:
                status, reason = "unresolved", "same as issue.tracker; confirm inheritance"
                keep[key] = value
            elif path in {"preset", "docs.preset", "docs.render", "forge", "forgeHost"}:
                status, reason = "unresolved", "retired; verify destination and intent"
            elif path in TUNING:
                status, reason = "automatic", "adaptive dispatch"
            elif path == "agents":
                self.agents(scope, value)
                continue
            elif path in POLICY:
                status = "unresolved"
                reason = "T3 Code only" if path == "launcher" else "retired; check invocation"
            elif path in INTEGRATIONS:
                new, fixed = INTEGRATIONS[path]
                enabled = value is not None and value is not False
                if enabled and value != fixed and new not in doc:
                    keep[key] = value  # unresolved custom integration, preserve until decided
                elif new not in doc:
                    keep[new] = enabled
                status, reason = "unresolved", "confirm integration " + new
            elif path in {"work.lock", "work.loop"} and value == {}:
                status, reason = "automatic", "retired empty section"
            elif path in RECORDS:
                status, reason = "unresolved", "move separately with record owner"
                if key == "syncTemplate":
                    keep[key] = value
            elif path == "work.priorityLabels":
                status, reason = "unresolved", "verify priority order or native Linear priority"
                if scope == "repo":
                    if not self.linear and ladder(value) == PRIORITY:
                        reason = "equivalent ladder; retain spellings and verify, no relabel"
                    self.mappings[path] = "native" if self.linear else PRIORITY
            elif prefix == "work.labels." and key in LABELS.keys() | ALIASES.keys():
                target = ALIASES.get(key, key)
                mapped = False if value is False else LABELS[target]
                if scope == "repo":
                    require(target == key or target not in doc, "conflicting lifecycle aliases")
                    self.mappings["work.labels." + target] = mapped
                if mapped is False:
                    keep[target] = False
                if mapped is not False or target != key:
                    status, reason = "unresolved", "verify mapping → " + str(mapped)
            elif path == "work.labels.repo":
                if scope == "repo":
                    self.mappings[path] = value
                keep[key] = value
            elif prefix == "maintainRepo.schedule." and key in node.get("propertyNames", {}).get("enum", []):
                if (isinstance(value, dict) and set(value) == {"days"}
                        and type(value["days"]) is int and value["days"] > 0):
                    days = 7 if key in ("merge-deps", "update-deps") else 30
                    status, reason = "unresolved", f"interval → {days} days"
                    keep[key] = True
                else:
                    keep[key] = value
            elif isinstance(value, dict) and value and path not in GRANTS and (key in props or path in ("work.loop", "work.lock")):
                replacement = self.visit(value, scope, path + ".", props.get(key, {}))
                if replacement or path == "maintainRepo.schedule":
                    keep[key] = replacement
                continue
            elif key in props:
                keep[key] = value
            else:
                status, reason = "unresolved", "unknown or legacy decision; inspect privately"
                if path not in {"work.loop", "work.lock", "forge", "forgeHost", "release.head",
                                "release.base", "docs.preset", "docs.render", "mergeDeps.verify"}:
                    path = prefix + "[redacted]"
                keep[key] = value
            if value is False:
                reason += " explicit opt-out"
            follow_up = path == "work.review.hints.followUp"
            if path in GRANTS and value is not False and (not follow_up or not isinstance(value, dict)
                    or any(route not in ("list", False) for route in value.values())):
                reason += (" permission: revalidate pushed scope" if scope == "repo" and path != "work.refine.scope"
                           else " permission ends; no transfer")
            if scope != "repo" and status == "kept":
                status = "unresolved"
                reason += " inert; check affected scope"
            self.report(scope, path, status, reason)
        return keep

    def agents(self, scope, value):
        def walk(v, prefix):
            if isinstance(v, dict) and v:
                for i, (k, child) in enumerate(v.items(), 1):
                    name = k if k in {"roles", "run", "rounds", "hard", "consensus", "escalate"} else f"[{i}]"
                    walk(child, prefix + "." + name)
            elif prefix.endswith(".rounds"):
                self.report(scope, prefix, "unresolved", "bound: reconcile before launch")
            else:
                self.report(scope, prefix, "temporary restriction",
                            "review opt-out" if v is False else "operator only; no authorization")
        walk(value, "agents")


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
    parser.add_argument("--observations", type=Path)
    args = parser.parse_args()
    root = Path(os.fsdecode(run("git", "rev-parse", "--show-toplevel").rstrip(b"\n")))
    schema = load(read(args.schema))
    require(isinstance(schema, dict) and "properties" in schema, "missing schema inventory")
    inv = Inventory(schema)
    runtime = run("sh", HERE / "check-dependencies.sh", HERE.parent)
    profile = os.environ.pop("TITUSKIRCH_SKILLS_PROFILE", None)
    paths = list(files(root / STEM))
    require(len(paths) <= 1, "conflicting project files")
    source = paths[0] if paths else None
    raw = read(source) if source else b"{}"
    ext = source.suffix[1:] if source else "json"
    if profile:
        print("Unset TITUSKIRCH_SKILLS_PROFILE before cutover.")
    print("Private layers and profiles end. No grant transfers. Set TITUSKIRCH_SKILLS_UNATTENDED=1 per run.")
    print("Unattended: scoped local writes only without grants. Hold unapproved outward actions.")
    document = decode(raw, ext)
    issue, work = document.get("issue"), document.get("work")
    inv.inherit = (isinstance(issue, dict) and isinstance(work, dict)
                   and isinstance(issue.get("tracker"), str) and issue["tracker"] == work.get("tracker"))
    tracker = issue.get("tracker") if isinstance(issue, dict) else None
    inv.linear = (work.get("tracker", tracker) if isinstance(work, dict) else tracker) == "linear"
    projected = inv.visit(document)
    personal = [stamp(profile)]
    for layer, stem in private():
        for i, path in enumerate(files(stem), 1):
            scope = f"{layer}[{i}]"
            try:
                content = read(path)
                personal.append(stamp(str(path), content.hex()))
                inv.visit(decode(content, path.suffix[1:]), scope)
            except (OSError, ValueError, subprocess.CalledProcessError):
                inv.report(scope, "[redacted]", "unresolved", "unreadable; inert")
    count = leases()
    require(list(files(root / STEM)) == paths and (not source or read(source) == raw),
            "project changed during inventory")
    print("Local lease records:", count)
    print("Resolve privately before retiring:", inv.holds)
    records = root / (STEM + ".records.json")
    history = read(records) if os.path.lexists(records) else None
    if args.candidate:
        require("syncTemplate" not in document, "have sync-template reconcile its record first")
        if "featuresOffered" in document:
            offered = document["featuresOffered"]
            current = load(history) if history else None
            require(isinstance(current, dict) and current.get("featuresOffered") == offered,
                    "verify matching offer history in records first")
            run("jq", "-e", "-L", HERE, "--slurpfile", "s", args.schema,
                'include "config-schema"; valid($s[0]."$defs".featureOfferRecord; $s[0])',
                data=encoded(offered))
        require(source, "need repository source")
        candidate = read(args.candidate)
        parsed = decode(candidate, ext)
        run("jq", "-e", "-L", HERE, "--slurpfile", "s", args.schema,
            'include "config-schema"; ($s | length) == 1 and valid($s[0]; $s[0])', data=encoded(parsed))
        if args.action != "read-back":
            if inv.inherit and isinstance(parsed.get("work"), dict) and "tracker" not in parsed["work"]:
                projected["work"].pop("tracker")
            elif inv.inherit and set(projected["work"]) == {"tracker"} and "work" not in parsed:
                del projected["work"]
            require(encoded(projected) == encoded(parsed), "candidate changes decisions; reconcile separately")
    if not args.observations:
        print("External mappings and active leases unknown. Obtain scoped read-back.")
        require(args.action == "preview", "missing observations")
        return
    obs = load(read(args.observations))
    require(isinstance(obs, dict) and all(isinstance(obs.get(k), str) and obs[k].strip()
            for k in ("scope", "revision")) and obs.get("complete") is True
            and isinstance(obs.get("leases"), list), "incomplete observations")
    print("External leases:", len(obs["leases"]))
    require(not count and not obs["leases"] and obs.get("drained") is True, "drain and re-read leases")
    require(source and args.candidate, "need repository source and candidate")
    context = stamp(str(source), revision(), source.stat().st_mode, schema, runtime.hex(), personal, obs,
                    candidate.hex(), history.hex() if history is not None else None)
    if args.action == "read-back":
        require(raw == candidate and args.token == context, "read-back drift; preserve both copies")
        require(encoded(load(run("sh", RESOLVER, "--document", "--repo", root))) == encoded(parsed),
                "worktree read-back mismatch")
        print("Verified worktree. Recheck pushed revision separately.")
        return
    require(isinstance(obs.get("mappings"), dict), "missing mappings")
    mappings = dict(obs["mappings"])
    if not inv.linear and "work.priorityLabels" in mappings:
        mappings["work.priorityLabels"] = ladder(mappings["work.priorityLabels"])
    require(encoded(mappings) == encoded(inv.mappings), "re-read mappings and opt-outs")
    require(encoded(obs.get("resolved")) == encoded(inv.holds), "resolve outstanding decisions")
    token = stamp(context, raw.hex(), source.stat().st_ino)
    if args.action == "preview":
        print("Confirm:", token)
    else:
        require(not profile and
                os.getenv("TITUSKIRCH_SKILLS_UNATTENDED", "0") == "0", "operator required")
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
