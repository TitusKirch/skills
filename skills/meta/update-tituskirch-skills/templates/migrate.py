"""Read-only setup migration. Keep tracker snapshots private and separate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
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
    "triaging": "ai: triaging", "awaitingDecision": "ai: awaiting decision",
    "needsRefinement": "ai: needs refinement", "needsInformation": "needs more information",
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
# What a profile may hand to the root besides a refusal. Anything else is set there on purpose or ends.
PLAIN = {"$schema", "language", "commit.language", "commit.scopes", "commit.scopeVocab", "pr.language", "pr.title",
         "issue.language", "issue.title", "issue.template", "docs.language", "docs.url", "docs.locales", "links"}
# Refusals that allow more: another check command, issues of other repositories, more merges.
WIDER = {"verify", "work.labels.repo", "mergeDeps.zeroMinorIsMajor"}
UNUSED = ("preset", "docs.preset", "docs.render", "work.admission", "work.loop.mode")
ENDED = {"attended": "use TITUSKIRCH_SKILLS_UNATTENDED=1 per run",
         "launcher": "T3 Code only",
         "agents": "limits and opt-outs end; record each one still wanted with the worker guard",
         "work.refine.scope": "permission ends"}
REASONS = ENDED | {"release.stages": "route ends", "work.priorityLabels": "another order; relabel first",
                   "forge": "verify the origin", "forgeHost": "verify the origin"}
STEP = "update-tituskirch-skills"
STEPS = {"tituskirch-skills-setup", "tituskirch-skills-config", "configure-tituskirch-skills"}
SCHEDULE, LIFECYCLE, STAGES = ("maintainRepo", "schedule"), ("work", "labels"), ("release", "stages")
# Settings inside these are decided one by one. Any other object is one decision.
SECTIONS = {tuple(name.split(".")) for name in """commit pr release mergeDeps pruneBranches maintainRepo issue docs
    maintainRepo.schedule triageInbox superviseRepo trust work work.labels work.review work.refine work.triage work.loop
    work.lock""".split()}
SWITCHES = {new for new, _ in INTEGRATIONS.values()}
RECORDS = {"syncTemplate": {"$ref": "#/$defs/syncTemplateRecord"}, "featuresOffered": {"$ref": "#/$defs/featureOfferRecord"}}
WORKERS = STEPS | set("""compact-readme design-brand implement-issue merge-deps refine-issue review-issue
    sync-manifest-links update-deps work-implement work-review write-agent-instructions write-contributing
    write-docs""".split())
ROLES = ("dependencies", "design", "implement", "reasoning", "refine", "review", "routine")
# Every retired name. A name that is neither here nor in the schema has no rule.
FORMER = {tuple(name.split(".")) for name in (
    *UNUSED, *ENDED, *BOUNDS, *INTEGRATIONS, "forge", "forgeHost", "release.head", "release.base", "work.parallel",
    "work.priorityLabels", "work.loop", "work.lock", "agents.roles",
    *("work.labels." + name for name in ALIASES),
    *("work.refine.scope[]." + name for name in "host namespace project repo store team tracker workspace".split()),
    *("maintainRepo.schedule." + name for name in STEPS), *(f"maintainRepo.schedule.{name}.days" for name in STEPS),
    *("agents." + name for name in WORKERS), *("agents.roles." + name for name in ROLES),
    *(f"agents.{name}.{key}" for name in (*WORKERS, *("roles." + role for role in ROLES))
      for key in ("run", "hard", "escalate", "rounds", "consensus")),
)}
ISSUE = re.compile(r"(\d+)(-[^/]*)?\.md")
# States nobody works in. Any other state counts as a claim.
RESTING = {None, "", *LABELS, *ALIASES} - {"implementing", "working", "reviewing", "refining", "triaging", "needsTriage", "needsRefinement", "awaitingDecision", "needsInformation", "hold"}
# What a value can say besides a plain value: only the default, or nothing its setting can express.
DEFAULT, LOST, MISSING = object(), object(), object()
AUTO, ASK, KEPT, JOINED = "automatic", "question", "kept", "joined"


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


ENCODER = json.JSONEncoder(sort_keys=True, allow_nan=False)


def encoded(value):
    return ENCODER.encode(value).encode()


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


def effective(doc, name=None):
    """The tracker settings of the root or one profile under current names, for the preview and the confirmation."""
    layer = {}
    for part in (doc, dig(doc, ("profiles", name))):
        part = {key: part[key] for key in ("work", "issue") if key in part} if isinstance(part, dict) else {}
        labels = dig(part, LIFECYCLE)
        if isinstance(labels, dict):
            said = {}
            for key, value in labels.items():
                said.setdefault(ALIASES.get(key, key), []).append(value)
            # Spellings that disagree stay a list, which is no name on any tracker.
            part["work"] = part["work"] | {"labels": {
                key: found[0] if all(same(found[0], value) for value in found) else found for key, found in said.items()}}
        layer = over(layer, part)
    return layer


def mapped(doc, name=None):
    """What decides which issues a tracker run sees and how it reads them."""
    layer = effective(doc, name)
    if dig(layer, "work") is False:
        return {"work": False}
    where, order = tracker(layer), dig(layer, "work.priorityLabels")

    def first(*names):
        return next((value for value in (dig(layer, key) for key in names) if value not in (MISSING, None)), None)

    found = {"work": True, "work.tracker": where, "work.priorityLabels": (
        PRIORITY if where == "linear" or order is MISSING or refuses(order) else ladder(order) or [order])}
    for key, label in LABELS.items():
        if (where, key) not in (("gitlab", "hold"), ("local", "reviewing")):
            value = first("work.labels." + key)
            # Local files hold the key itself, so only a marker has a name there.
            named = value is not None and (where != "local" or key in ("needsTriage", "hold") or not isinstance(value, str))
            found["work.labels." + key] = value if named else label
    if where == "linear":
        found |= {name: first(name, name.replace("work", "issue")) for name in (
            "work.labels.repo", "work.linear.workspace", "work.linear.team", "work.linear.statuses", "work.linear.states")}
    elif where == "local":
        found["work.local.dir"] = first("work.local.dir", "issue.local.dir") or ".agents/issues"
    return found


def relabelled(doc, result):
    """Every tracker setting that changes, with what the tracker has to show for it, and where it changes."""
    found, where, profiles = {}, [], doc.get("profiles")
    for index, name in enumerate((None, *(profiles if isinstance(profiles, dict) else ()))):
        old, new = mapped(doc, name), mapped(result, name)
        for key, value in new.items():
            pair = [old.get(key, value), value]
            if new.get("work.tracker") == "github":  # Label names there ignore case.
                pair = [json.loads(encoded(item).lower()) for item in pair]
            if not same(*pair):
                require(same(found.setdefault(key, value), value), "a profile keeps another " + key + "; decide both")
                where.append(f"profile[{index}]" if index else "the root")
    return found, list(dict.fromkeys(where))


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


def layers(doc):
    """The root and each profile over it, merged as the runtime did before profiles ended."""
    body, found = {k: v for k, v in doc.items() if k != "profiles"}, doc.get("profiles")
    return [body] + [over(body, part) if isinstance(part, dict) else body
                     for part in (found.values() if isinstance(found, dict) else ())]


def claims(doc):
    """Issues of a committed local store that may be claimed. None where only the tracker knows."""
    if doc.get("work") is False:
        return set()
    trees = run("git", "worktree", "list", "--porcelain", "-z").split(b"\0")
    if tracker(doc) != "local" or trees[1] == b"bare" or load(run("sh", RESOLVER, "--project")).get("mode") != "ordinary":
        return None
    main = Path(os.fsdecode(trees[0][9:]))
    named = [value for value in (dig(doc, "work.local.dir"), dig(doc, "issue.local.dir")) if isinstance(value, str)]
    store = main / (named + [".agents/issues"])[0]
    texts = {(path.name, path.read_bytes()) for path in entries(store) if ISSUE.fullmatch(path.name)}
    # The main tree can be on another branch while the claim is on the base, here or as last fetched.
    folder, base = os.path.normpath(store.relative_to(main)), dig(doc, "pr.base")
    names = [base] if isinstance(base, str) else [name for name in ("dev", default_branch()) if name]
    refs = {ref: tip(ref) for name in names for ref in (f"refs/remotes/origin/{name}", f"refs/heads/{name}")}
    shared = b"origin" in run("git", "remote").split()
    if not shared and not isinstance(base, str):
        refs["HEAD"] = tip("HEAD")
    require(any(commit for ref, commit in refs.items() if not shared or ref.startswith("refs/remotes/")),
            "cannot read issues on the base branch; fetch it and preview again")
    for commit in filter(None, refs.values()):
        listed = run("git", "ls-tree", "-r", "-z", "--full-tree", "--name-only", commit, "--", folder)
        for name in filter(None, os.fsdecode(listed).split("\0")):
            require(name != folder, "the issue folder is not a folder on the base branch")
            file = name.removeprefix(folder + "/")
            if ISSUE.fullmatch(file):
                texts.add((file, run("git", "cat-file", "blob", f"{commit}:{name}")))
    issue = runpy.run_path(str(HERE / "project-store.py"))["issue"] if texts else None
    return {file for file, text in texts if state(issue, file, text) not in RESTING}


def tip(ref):
    found = subprocess.run(["git", "rev-parse", "--verify", "-q", ref + "^{commit}"], check=False, capture_output=True)
    return found.stdout.decode().strip()


def state(issue, file, text):
    """The lifecycle key of one issue file. False, which no state is, if the readers of the tracker refuse it."""
    try:
        return issue(text, int(ISSUE.fullmatch(file)[1]))["state"]
    except (ValueError, KeyError, TypeError, RecursionError):
        pass  # Committed files may hold more than the private store writes. Only the YAML reader knows them.
    head = re.match(rb"---\r?\n(.*?)\r?\n---(?:\r?\n|$)", text, re.S)
    try:
        found = decode(head[1], "yaml").get("state") if head else False
        return found if found is None or isinstance(found, str) else False
    except (ValueError, subprocess.CalledProcessError):
        return False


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
    """The names one trusted schema node lists."""
    found = {}
    for part in variants(schema, node):
        found.update(dict.fromkeys(part.get("propertyNames", {}).get("enum", ()), {"properties": {"days": {}}}))
        found.update(part.get("properties", {}))
    return found


def strays(schema, value, node, former, path=(), form=()):
    """Names nothing knows. `form` is the path as the tables spell it."""
    if isinstance(value, list):
        items = next((part["items"] for part in variants(schema, node) if "items" in part), {})
        for index, item in enumerate(value):
            yield from strays(schema, item, items, former, path[:-1] + (f"{path[-1]}[{index}]",),
                              form[:-1] + (form[-1] + "[]",))
    elif isinstance(value, dict):
        props = properties(schema, node)
        for key, item in value.items():
            here, known = path + (key,), form + (key,)
            if key in props or known in former:
                yield from strays(schema, item, props.get(key, {}), former, here, known)
            else:
                yield here


def shown(name):
    """Repository key names are public. Escape anything that could forge output."""
    return name if re.fullmatch(r"[][\w$.,:-]+", name) else json.dumps(name)


def check(value, schema):
    run("jq", "-e", "-L", HERE, "--slurpfile", "s", schema,
        'include "config-schema"; ($s | length) == 1 and valid($s[0]; $s[0])', data=encoded(value))


def dig(doc, path):
    for key in path.split(".") if isinstance(path, str) else path:
        if not isinstance(doc, dict) or key not in doc:
            return MISSING
        doc = doc[key]
    return doc


def same(a, b):
    if any(value in (DEFAULT, LOST, MISSING) for value in (a, b)):
        return a is DEFAULT and b is DEFAULT
    return encoded(a) == encoded(b)


def over(base, value):
    """One layer over another: sections merge, everything else is replaced."""
    if not isinstance(base, dict) or not isinstance(value, dict):
        return value
    return base | {key: over(base.get(key), item) for key, item in value.items()}


def refuses(value):
    return value is None or value is False


def allows(schema, path, value):
    """Whether a setting takes this refusal."""
    node = schema
    for key in path:
        node = properties(schema, node).get(key, {})
    kind = "null" if value is None else "boolean"
    return any(part.get("const", MISSING) is value or any(item is value for item in part.get("enum", ()))
               or kind in part.get("type", ()) for part in variants(schema, node))


def interval(step):
    return 7 if step in ("merge-deps", "update-deps") else 30


def agreed(spelled):
    """What all spellings of one setting say, or LOST."""
    first, *others = (sense for _, sense in spelled.values())
    return first if all(same(first, other) for other in others) else LOST


def explain(name, spelled):
    """Why a value cannot simply go. Only numbers are shown."""
    value = next(iter(spelled.values()))[0]
    if name in BOUNDS or name == "work.parallel":
        return "limit ends without an equivalent" + (f" ({value})" if type(value) is int else "")
    if name.startswith("maintainRepo.schedule."):
        return f"interval ends; runs every {interval(name[22:])} days"
    if name.startswith("work.labels."):
        return "custom label; relabel first"
    return "custom integrations end" if name in SWITCHES else REASONS.get(name, "retired")


def room(doc, path):
    """Whether every section above a setting can hold it."""
    return all(isinstance(at, dict) or at is MISSING for at in (dig(doc, path[:end]) for end in range(1, len(path))))


def written(path, value):
    """What a row writes. Other values than switches and routes stay private."""
    if value is DEFAULT:
        return "removed"
    return ".".join(path) + (f": {json.dumps(value)}" if type(value) is bool or path == STAGES else "")


class Inventory:
    """One decision per setting, over every spelling of it in one layer."""

    def __init__(self, schema, document, records, origin=lambda: {}, default=lambda: None, stored=lambda key: None):
        self.schema, self.document, self.records = schema, document, records
        self.origin, self.default, self.stored = origin, default, stored
        # Per row its choices: paths to drop, the setting to write and its value.
        self.rows, self.ops, self.retained = [], {}, []

    def report(self, scope, path, status, reason, choices=()):
        self.rows.append((scope, ".".join(path), status, reason.strip(), choices))
        return len(self.rows)

    def ask(self, scope, path, reason, choices):
        text = "; ".join(f"{choice}: {written(at, new)}" for choice, (_, at, new) in choices.items())
        row = self.report(scope, path, ASK, f"{reason} → {text}", tuple(choices))
        self.ops[row] = choices
        return row

    def gaps(self):
        """Names without a class, at any depth of the config, its profiles and the records file."""
        base = {**self.schema, "properties": self.schema["properties"] | {"defaultProfile": {}} | RECORDS}
        layers = [("", {k: v for k, v in self.document.items() if k != "profiles"}, base, FORMER),
                  ("records.", self.records, {"properties": {"$schema": {}, "declinedProductSkills": {}} | RECORDS}, ())]
        profiles = self.document.get("profiles")
        if refuses(profiles):
            profiles = {}
        if not isinstance(profiles, dict):
            layers.append(("profiles", None, {}, ()))
        else:
            layers += [(f"profile[{i}].", p, self.schema, FORMER) for i, p in enumerate(profiles.values(), 1)
                       if not refuses(p)]
        for prefix, layer, node, former in layers:
            if not isinstance(layer, dict):
                yield prefix.rstrip(".")
            else:
                yield from (prefix + ".".join(path) for path in strays(self.schema, layer, node, former))

    def units(self, doc, path=()):
        """Every value that is decided as a whole."""
        for key, value in doc.items():
            here = path + (key,)
            if isinstance(value, dict) and value and here in SECTIONS:
                yield from self.units(value, here)
            else:
                yield here, value

    def sense(self, path, value, linear=False):
        """The current setting a value stands for and what it says there."""
        name, key = ".".join(path), path[-1]
        refusal = refuses(value)
        for old, (new, fixed) in INTEGRATIONS.items():
            if name in (old, new):
                return tuple(new.split(".")), (value if name == new and type(value) is bool
                                               else True if value == fixed else False if refusal else LOST)
        if path[:-1] == LIFECYCLE and key != "repo":
            target = ALIASES.get(key, key)
            return LIFECYCLE + (target,), DEFAULT if value == LABELS[target] else False if value is False else LOST
        if path[:-1] == SCHEDULE:
            target = STEP if key in STEPS else key
            return SCHEDULE + (target,), (value if type(value) is bool
                                          else True if same(value, {"days": interval(target)}) else LOST)
        if name in ("release.head", "release.base"):
            return STAGES, LOST
        harmless = {
            "work.parallel": value is True,
            "work.priorityLabels": linear and not refusal or ladder(value) == PRIORITY,
            "work.loop": value == {}, "work.lock": value == {},
            "defaultProfile": isinstance(value, str),
            **dict.fromkeys(UNUSED, value is True or isinstance(value, str)),
        }
        if name in harmless:
            return path, DEFAULT if harmless[name] else LOST
        if name in ("forge", "forgeHost"):
            return path, DEFAULT if (not refusal and same(value, dig(self.document, name))
                                     and self.origin().get(name) == "matches; removable") else LOST
        if name in ENDED or name in BOUNDS or (
                name == "work.labels.repo" and value is not False and not (value and isinstance(value, str))):
            return path, LOST
        return path, value

    def settings(self, doc, linear):
        """Group one layer: setting → {path: (value, sense)}."""
        found = {}
        for path, value in self.units(doc):
            target, sense = self.sense(path, value, linear)
            found.setdefault(target, {})[path] = value, sense
        return found

    def route(self, spelled, layer):
        """The stages a former release route stands for, if both ends are known."""
        value = {path[-1]: value for path, (value, _) in spelled.items()}
        bases = [dig(doc, "pr.base") for doc in (layer, self.document)]
        ends = [value.get("head", bases[bases[0] is MISSING]), value.get("base", self.default())]
        if "stages" in value or not all(isinstance(end, str) and end for end in ends):
            return LOST
        return ends[:1] if ends[0] == ends[1] else ends

    def visit(self):
        body, *_ = merged = layers(self.document)
        # Linear ignored the order only where no profile led to another tracker.
        self.root = self.settings(body, all(tracker(layer) == "linear" for layer in merged))
        for target, spelled in self.root.items():
            self.decide(target, spelled)
        self.profiles()

    def decide(self, target, spelled):
        """Root settings: keep, change without a loss, or ask."""
        paths, name = sorted(spelled, key=target.__eq__), ".".join(target)
        if target in (("syncTemplate",), ("featuresOffered",)):
            if name == "featuresOffered" and (self.stored(name) or {}).get("source") == "both":
                self.ask("repo", target, "equal in the records file", {"take": (paths, target, DEFAULT)})
            else:
                self.retained += paths
                self.report("repo", target, KEPT, "its owner moves it to the records file first")
            return
        said = agreed(spelled)
        if paths == [target] and same(said, spelled[target][0]):
            self.report("repo", target, KEPT, "")
            return
        refused = any(refuses(value) for value, _ in spelled.values())
        plain = target[:-1] == SCHEDULE or not any(
            refuses(value) and (path != target or value is None) for path, (value, _) in spelled.items())
        if said is not LOST and plain:
            for path in paths:
                self.ops[self.report("repo", path, AUTO, "same meaning → " + written(target, said))] = {
                    AUTO: ([path], target, said)}
            return
        switch = target[:-1] == SCHEDULE or name in SWITCHES
        choices = {"take": (paths, target, said if said is False else True if switch else DEFAULT)}
        reason = "refusal" if said is False else "settings disagree" if len(paths) > 1 and target != STAGES else explain(name, spelled)
        if (switch or refused and target[:-1] == LIFECYCLE) and said is not False:
            choices["off"] = paths, target, False
        if target == STAGES:
            choices["take"] = [path for path in paths if path != STAGES], target, DEFAULT
            stages = self.route(spelled, self.document)
            if stages is not LOST:
                choices = {"move": (paths, target, stages), **choices}
        self.ask("repo", paths[0], reason, choices)
        for path in paths[1:]:
            self.report("repo", path, JOINED, "decided with " + ".".join(paths[0]))

    def effective(self, target):
        """What the root says about a setting today, under any spelling. LOST if that is open."""
        if target in self.root:
            return agreed(self.root[target])
        if not room(self.document, target):
            return LOST
        value = dig(self.document, target)
        return value if isinstance(value, dict) else True if ".".join(target) in SWITCHES else DEFAULT

    def profiles(self):
        found = self.document.get("profiles", MISSING)
        if found is MISSING:
            return
        if not isinstance(found, dict):
            self.ask("repo", ("profiles",), "refusal ends", {"take": ([("profiles",)], ("profiles",), DEFAULT)})
            return
        groups = {}
        for index, (name, profile) in enumerate(found.items(), 1):
            if not isinstance(profile, dict):
                groups[index] = ("profiles",), {("profiles",): (profile, LOST)}, LOST, [index], [("profiles", name)]
                continue
            layer = self.settings(profile, tracker(over(self.document, profile)) == "linear")
            for target, spelled in layer.items():
                said, root = agreed(spelled), self.effective(target)
                if target == STAGES and said is LOST:
                    said = self.route(spelled, profile)
                if (spelled == self.root.get(target) or same(said, root) or said == {} and root is DEFAULT
                        or isinstance(root, dict) and isinstance(said, dict) and same(over(root, said), root)):
                    continue
                key = target, repr(said), encoded(sorted((path, value) for path, (value, _) in spelled.items()))
                group = groups.setdefault(key, (target, spelled, said, [], []))
                group[3].append(index)
                group[4].extend(("profiles", name) + path for path in spelled)
        for target, spelled, said, where, paths in groups.values():
            self.differs(target, spelled, said, "repo.profile" + str(where).replace(" ", ""), paths)
        if not groups:
            self.ops[self.report("repo", ("profiles",), AUTO, "every value is redundant or already at the root")] = {
                AUTO: ([("profiles",)], ("profiles",), DEFAULT)}

    def differs(self, target, spelled, said, scope, paths):
        """A profile value the root does not say. Only a plain setting or a known opt-out can move."""
        name = ".".join(target)
        refused = any(refuses(value) for value, _ in spelled.values())
        optional = name in SWITCHES or target[:-1] == SCHEDULE or target[:-1] == LIFECYCLE and target[-1] in LABELS
        if said is LOST and refused and optional:
            said = False
        choices = {"take": (paths, target, DEFAULT)}
        reason = "the root says otherwise" if said is DEFAULT else "refusal" if refused else explain(name, spelled)
        moves = (said is False and optional or name not in WIDER and allows(self.schema, target, said) if refuses(said)
                 else name in PLAIN and not refused)
        if moves and room(self.document, target):
            old = dig(self.document, target)
            choices = {"move": (paths, target, over(old, said)), **choices}
            reason = "differs from the root" if not refuses(said) else "take ends the refusal" + (
                "" if old is MISSING else ", move ends what the root says")
        elif said is not LOST and said is not DEFAULT:
            reason = ("refusal " if refused else "") + "ends with the profile; to keep it, set it separately at the root"
        first, *others = map(".".join, spelled)
        if others:
            reason += "; also decides " + ", ".join(others)
        self.ask(scope, (first,), reason, choices)

    def personal(self, doc, scope):
        """Ignored files stay untouched. Ask unless the root says the same or nothing can be lost."""
        contexts = [(scope, doc)]
        extra = doc.get("profiles")
        if isinstance(extra, dict):
            contexts += [(f"{scope}.profile[{i}]", p) for i, p in enumerate(extra.values(), 1)]
        for name, part in contexts:
            if not isinstance(part, dict):
                self.report(name, ("profiles",), ASK, "ended with this file", ("take",))
                continue
            part = {k: v for k, v in part.items() if k != "profiles"}
            unknown = set(strays(self.schema, part, self.schema, FORMER))
            for path, value in self.units(part):
                shown = path[:-1] + ("[redacted]",) if path in unknown else path
                if (same(dig(self.document, path), value) or self.sense(path, value)[1] is DEFAULT
                        or ".".join(path) in PLAIN | {"launcher"}):
                    self.report(name, shown, "inert", "")
                else:
                    self.report(name, shown, ASK, "ended with this file; set it at the root to keep it", ("take",))

    def project(self, answers):
        """Apply automatic rows and answered questions. Every other value stays."""
        result, plain, writes, kept = json.loads(encoded(self.document)), {}, {}, []
        for row, choices in self.ops.items():
            choice = AUTO if AUTO in choices else answers.get(row, "keep")
            if choice == "keep":
                kept += next(iter(choices.values()))[0]
                continue
            paths, target, new = choices[choice]
            for path in paths:
                remove(result, path)
            if new is DEFAULT:
                continue
            if choice == AUTO:
                plain[target] = new
            else:
                require(target not in writes or same(writes[target], new), "two answers set " + ".".join(target))
                writes[target] = new
        for path, value in (plain | writes).items():
            place(result, path, value)
        held = "profiles" in result and any(path[0] == "profiles" for path in kept)
        if not held:
            result.pop("profiles", None)
        elif isinstance(self.document.get("defaultProfile"), str):
            kept.append(("defaultProfile",))
            result["defaultProfile"] = self.document["defaultProfile"]
        # A written section must not swallow an open question or another answer.
        for path in kept:
            require(same(dig(result, path), dig(self.document, path)), "an answer would replace an open question; decide both")
        require(all(same(dig(result, path), value) for path, value in writes.items()), "two answers exclude each other")
        clean = json.loads(encoded(result))
        for path in kept + self.retained + [("profiles",)]:
            remove(clean, path)
        return result, clean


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
    """The work tracker of one merged layer, or None if it is not certain."""
    for section in ("work", "issue"):
        value = dig(doc, section + ".tracker")
        if value is not MISSING and not refuses(value):
            return value if isinstance(value, str) else None
    return None


def idle(doc, default):
    """Valid settings that cannot take effect here. Reported, never rewritten."""
    where = tracker(doc)
    on = lambda name: dig(doc, name) not in (MISSING, None, False)
    off = lambda *names: any(dig(doc, name) is False for name in names)
    if on("work.refine.append") and where not in ("linear", "local"):
        yield (f"work.refine.append ({where or 'an unset tracker'} has no append; "
               "work.refine.replaceBody is a separate, wider permission)")
    if on("mergeDeps.zeroMinorIsMajor") and dig(doc, "mergeDeps.merge") not in ("grouped", "all"):
        yield "mergeDeps.zeroMinorIsMajor (needs mergeDeps.merge grouped or all)"
    if on("verifyCi") and (off("work") or where == "gitlab" or not on("verifyTiers")
                           or str(dig(doc, "work.branch")).startswith("branch:")):
        yield "verifyCi (needs enabled work, verifyTiers and GitHub worktree requests)"
    if on("superviseRepo.closeAccepted") and (where == "local" or off("work", "superviseRepo.review")
            or where == "linear" and not on("work.linear.states.done")):
        yield "superviseRepo.closeAccepted (needs enabled work and review, and a tracker that can close)"
    stages = dig(doc, "release.stages")
    if on("release.promote") and (len(stages) < 2 if isinstance(stages, list)
                                  else (dig(doc, "pr.base") if on("pr.base")
                                        else "dev" if tip("refs/remotes/origin/dev") else default) == default):
        yield "release.promote (the release chain has no promotion edge)"


def mapping(source, ref, name=None):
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
    require(name is None or source != "--mapping-revision" or dig(cfg, ("profiles", name)) is not MISSING,
            "no such profile")
    cfg = effective(cfg, name)
    labels = dig(cfg, LIFECYCLE)
    for key, value in labels.items() if isinstance(labels, dict) else ():
        require(value is None or value is False or isinstance(value, str),
                f"work.labels.{key} has no single name; settle it in its own commit first")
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
    past = load(history) if history is not None else {}

    def stored(key, folder=root):
        """What the reader of the records owner says about one record, or None if it refuses."""
        reader = (HERE.parent / "REFERENCE.md").read_text().split("# records-read:begin\n")[1]
        reader = reader.split("# records-read:end")[0] + 'read_record "$@"'
        try:
            return load(subprocess.run(["sh", "-c", reader, "sh", key, folder], env=os.environ | {"resolver": str(RESOLVER)},
                                       check=True, capture_output=True).stdout)
        except subprocess.CalledProcessError:
            return None

    def origin():
        """Judge forge settings by the resolver's verified destination."""
        try:
            head = load(run("sh", RESOLVER, "--document", "--revision", "HEAD", "--repo", root) or b"{}")
            legacy = load(run("sh", RESOLVER, "--forge", "--repo", root))["legacy"]
            return {row["key"]: row["status"] for row in legacy if same(dig(head, row["key"]), dig(document, row["key"]))}
        except (ValueError, KeyError, TypeError, subprocess.CalledProcessError):
            return {}

    inv = Inventory(schema, document, past, origin, default_branch, stored)
    gaps = [shown(name) for name in inv.gaps()]
    require(not gaps, "no migration rule for " + ", ".join(gaps) + "; leave this config unchanged")
    if history is not None:
        with tempfile.TemporaryDirectory() as alone:
            (Path(alone) / records.name).write_bytes(history)
            require(all(stored(key, alone) for key in ("declinedProductSkills", *RECORDS)),
                    "the records file is invalid; its owner repairs it first")
    if profile:
        print("Unset TITUSKIRCH_SKILLS_PROFILE before cutover.")
    inv.visit()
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
    notes, default = {}, default_branch()
    for index, layer in enumerate(layers(document)):
        for line in idle(layer, default):
            notes.setdefault(line, []).append(index)
    for line, where in notes.items():
        print("No effect:", line + ("" if 0 in where else f" in profile{where}"))
    print("Local lease records:", count)
    questions = [n for n, row in enumerate(inv.rows, 1) if row[2] is ASK]
    print("Questions:", questions)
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
        check(clean, args.schema)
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
        found = [claims(layer) for layer in layers(document)]
        require(None not in found or args.claims is not None, "read the active claims of the tracker and pass --claims")
        named = ", ".join(sorted({shown(file) for files in found for file in files or ()}))
        require(not named and not args.claims, f"active claims or unreadable issues ({named or 'on the tracker'}); "
                "finish them and preview again")
    require(not count, "live work leases; finish them and preview again")
    # Only a relabelling needs the tracker. Everything else is decided by the file alone.
    mappings, where = relabelled(document, parsed)
    obs = None
    if mappings or args.observations:
        require(args.observations, "observe the relabelled tracker first, as seen by " + ", ".join(where))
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
        if len(sys.argv) in (3, 4) and sys.argv[1] in ("--mapping-revision", "--mapping-candidate", "--mapping-read-back"):
            mapping(*sys.argv[1:])
        elif sys.argv[1:] == ["--check-json"]:
            load(sys.stdin.buffer.read())
        else:
            main()
    except (OSError, ValueError, KeyError, IndexError, TypeError, RecursionError, subprocess.CalledProcessError):
        raise SystemExit("migration held: check installation, schema and input privately") from None
