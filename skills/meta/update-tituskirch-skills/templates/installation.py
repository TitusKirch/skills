#!/usr/bin/env python3
"""Inspect TitusKirch skill installations without loading their code or configuration."""

import sys

sys.dont_write_bytecode = True

import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import tempfile
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path


CHECK = Path(__file__).with_name("check-dependencies.sh")
NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
RECEIPT = "tituskirch-installation.json"
SOURCE = "tituskirch/skills"
# Only these addresses reach the suite's repository. Another host can serve the same path.
SUITE_URL = re.compile(r"(?:https://(?:[^@/]+@)?|ssh://(?:[^@/]+@)?|[^@/:]+@)github\.com[/:]" + SOURCE
                       + r"(?:\.git)?/?", re.I)


class InspectionError(Exception):
    pass


INSPECTION_ERRORS = (InspectionError, OSError, ValueError)


def scoped_path(value):
    path = Path(value).absolute()
    if any(c in str(path) for c in "\t\r\n"):
        raise argparse.ArgumentTypeError("scope paths cannot contain tabs or newlines")
    return path


def present(path):
    return path.exists() or path.is_symlink()


def entries(root):
    if not present(root):
        return []
    if not root.is_dir():
        raise InspectionError(f"{root} is not a readable skills directory")
    return sorted(path for path in root.iterdir() if not path.name.startswith("."))


def is_skill(path):
    return present(path / "SKILL.md") or present(path / "dependencies.tsv")


def is_provider(path):
    return present(path / "capabilities.tsv")


def rows(path):
    if not path.is_file():
        return []
    return [line.split("\t") for line in path.read_text().splitlines()]


def check(path, scopes, extra=()):
    command = ["sh", str(CHECK), str(path), "--scope-only", *extra]
    for scope in scopes:
        command.extend(("--scope", str(scope)))
    result = subprocess.run(command, text=True, capture_output=True, check=False)
    if result.returncode not in (0, 1) or (result.returncode == 1 and not result.stderr.strip()):
        raise InspectionError(f"dependency checker failed for {path.name} (exit {result.returncode})")
    return result.returncode == 0, result.stdout if result.returncode == 0 else result.stderr.strip()


def check_skill(path, name, scopes, extra=()):
    healthy, result = check(path, scopes, extra)
    if healthy:
        actual = result.split("\t", 2)[1]
        if actual != name:
            return False, f"{name}: expected this skill, but SKILL.md declares {actual}."
    return healthy, result


def versions(path, capability):
    for line in path.read_text().splitlines():
        parts = line.split()
        if parts[:3] == ["#", "skill-capability:", capability]:
            return " ".join(parts[3:])
    return "unknown"


def binding_report(plan):
    for row in plan.splitlines():
        kind, capability, path, _, chain, version = row.split("\t")
        if kind == "external":
            yield f"  {chain}: required external skill at {path}"
        if kind in ("shared", "standalone"):
            yield (f"  {chain}: requires {version}, offers {versions(Path(path), capability)} "
                   f"at {path} ({kind})")


def binding_entries(plan):
    for row in plan.splitlines():
        kind, key, file, *_ = row.split("\t")
        if kind == "skill":
            yield key, True
        elif kind == "file" and Path(file).name == "capabilities.tsv":
            yield Path(file).parent.name, False


def inspect_skill(path, scopes):
    origin = link_destination(path / "SKILL.md") or link_destination(path)
    if path.is_symlink() and not path.is_dir():
        return False, [f"{path.name}: dangling or invalid installation link ({path}) -> {origin}"], []
    healthy, result = check_skill(path, path.name, scopes)
    summary = f"{path.name}: {'runnable' if healthy else 'not runnable'} ({path})"
    report = [summary + (f" -> {origin}" if origin else "")]
    report.extend(binding_report(result) if healthy else [f"  {result}"])
    evidence = [result]
    for row in rows(path / "dependencies.tsv"):
        if len(row) == 4 and row[0] == "optional" and NAME.fullmatch(row[2]):
            available, optional = check(path, scopes, ("--optional", row[1])) if healthy else (False, "")
            evidence.append(optional)
            report.append(f"  {row[2]}: optional default, "
                          + ("available" if available else "use the documented fallback if enabled"))
    return healthy, report, evidence


def suite_workflow(path):
    if present(path / "dependencies.tsv") or present(path / "templates/check-dependencies.sh"):
        return True
    origin = link_destination(path / "SKILL.md")
    source = link_destination(path) or (origin.parent if origin else None)
    if not source:
        return False
    scope = path.parent.resolve()
    if source.parent.name.startswith(generation_prefix(scope)):
        if source.parent.parent == scope.parent:
            return True
        # A project move can leave an absolute activation link pointing to its old release.
        if path.is_symlink() and source.name == path.name and not path.exists():
            return True
    # Development installs link a folder or its entries into the checkout's skill tree.
    return (source.parent.parent.name == "skills"
            and source.parent.name in ("docs", "meta", "repo", "work")) or (
                source.parent.name == "cores" and (source.parent.parent / "scripts/skills-lib.sh").is_file())


def doctor(args):
    scopes = [args.scope, *args.additional_scope]
    print("Inspecting " + ", ".join(map(str, scopes)))
    visible = {}
    incomplete = False

    def failed(location, error, retry=False):
        nonlocal incomplete
        suffix = ". Run doctor again." if retry else ""
        print(f"{location}: inspection incomplete ({error}){suffix}")
        incomplete = True

    for scope in scopes:
        try:
            visible[scope] = registry_view([scope])
        except (InspectionError, OSError) as error:
            failed(scope, error)
    paths = [path for view in visible.values() for path in view]
    providers = [path for path in paths if is_provider(path)]
    installed = [path for path in paths if path not in providers
                 and (path.name in args.skill if args.skill else suite_workflow(path))]
    healthy = True
    inspected = {}

    def probe(path):
        if path in providers:
            return True, provider_report(path), []
        return inspect_skill(path, scopes)

    for path in [*providers, *installed]:
        try:
            inspected[path] = probe(path)
        except INSPECTION_ERRORS as error:
            # A named skill that runs a damaged core fails on its own.
            others = incomplete
            failed(path.name, error)
            incomplete = others or not (args.skill and path in providers)
    # Compare complete checker plans, including checksums of the files they bind.
    for path, observation in inspected.items():
        try:
            if probe(path) != observation:
                raise InspectionError("dependency evidence changed")
            runnable, report, _ = observation
            print(*report, sep="\n")
            healthy &= runnable
        except INSPECTION_ERRORS as error:
            failed(path.name, error, retry=True)
    problems = []
    for scope, view in visible.items():
        try:
            problems.extend(generation_issues(scope.resolve(), args.skill))
            if registry_view([scope]) != view:
                raise InspectionError("the registry changed while it was inspected")
        except INSPECTION_ERRORS as error:
            failed(scope, error, retry=True)
    if problems:
        print(*problems, sep="\n")
    elif not installed:
        print(f"{', '.join(args.skill) or 'Skills'} missing. Install the selected release in the intended scope.")
    if not healthy or problems:
        print("Repair the named scope with a compatible release or restore a complete standalone install.")
    return 2 if incomplete else int(not healthy or bool(problems) or not installed)


def release_entries(roots):
    found = {}
    for root in roots:
        if not root.is_dir():
            raise InspectionError(f"release directory is missing: {root}")
        for path in entries(root):
            if not (path.is_dir() or path.is_symlink()):
                continue
            if path.name in found and found[path.name].resolve() != path.resolve():
                raise InspectionError(f"competing release entries for {path.name}")
            found[path.name] = path
    return found


def provider_report(path):
    if not NAME.fullmatch(path.name):
        raise InspectionError(f"{path}: invalid provider folder name")
    healthy, result = check(path, (), ("--provider-index",))
    if not healthy:
        raise InspectionError(result)
    return [f"  {path.name}: {capability} offers {offered} at {entry}"
            for capability, offered, entry in (row.split("\t") for row in result.splitlines())]


def snapshot(path, omit_evals=False):
    """Fingerprint a released tree, excluding developer fixtures at its root."""
    manifest = {}

    def scan(directory):
        for item in sorted(directory.iterdir()):
            if omit_evals and directory == path and item.name == "evals":
                continue
            info = item.lstat()
            name = item.relative_to(path).as_posix()
            if stat.S_ISDIR(info.st_mode):
                manifest[name] = ["directory", stat.S_IMODE(info.st_mode)]
                scan(item)
            elif stat.S_ISREG(info.st_mode) and not item.name.startswith(".tituskirch-skills."):
                with item.open("rb") as stream:
                    digest = hashlib.sha256()
                    for block in iter(lambda: stream.read(1024 * 1024), b""):
                        digest.update(block)
                manifest[name] = ["file", stat.S_IMODE(info.st_mode), digest.hexdigest()]
            else:
                raise InspectionError(f"{item}: expected a regular release file or directory")

    if path.is_symlink() or not path.is_dir():
        raise InspectionError(f"{path}: expected a real release directory")
    manifest["."] = ["directory", stat.S_IMODE(path.stat().st_mode)]
    scan(path)
    return manifest


def generation_prefix(scope):
    return f".tituskirch-{scope.name}-"


def receipt(generation, scope=None):
    file = generation / RECEIPT
    if generation.is_symlink() or file.is_symlink() or not file.is_file():
        return None
    info = generation.stat()
    if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
        return None
    data = json.loads(file.read_text())
    if not isinstance(data, dict) or not isinstance(data.get("scope"), str):
        return None
    declared = Path(data["scope"])
    scope = scope or declared
    entries = data.get("entries")
    if (generation.parent == scope.parent and generation.name.startswith(generation_prefix(scope))
            and data.get("version") == 1 and data["scope"] == str(scope) and isinstance(entries, dict)):
        origin = data.get("origin")
        return declared, entries, origin if isinstance(origin, dict) else {}
    return None


def link_destination(path):
    if path.is_symlink():
        return Path(os.path.abspath(path.parent.resolve() / os.readlink(path)))
    return None


def local_git(root, *args, missing=False, raw=False, data=None):
    env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
    env.update(GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="", LC_ALL="C", TITUSKIRCH_NO_FILTER="")
    try:
        run = subprocess.run(
            ["git", "--no-optional-locks", "--no-replace-objects", "-c", "core.fsmonitor=false", *args],
            cwd=root, env=env, input=data, capture_output=True, timeout=5,
        )
        if run.returncode == 0 or (missing and run.returncode == 1):
            return run.stdout if raw else run.stdout.decode(errors="replace").strip()
    except (OSError, subprocess.TimeoutExpired):
        pass
    return None


def checkout_root(folder):
    """The folder holding skills/ or cores/."""
    return [folder, *folder.parents][:3 if folder.parent.name == "cores" else 4][-1]


def checkout_for(loaded):
    root = checkout_root(loaded.parent)
    if ({root / "cores", root / "skills"} & {*loaded.parents} and local_git(root, "rev-parse", "--show-prefix") == ""
            and local_git(root, "cat-file", "-t", f"HEAD:{loaded.relative_to(root).as_posix()}") == "blob"):
        return root
    return None


def checkout_revisions(root):
    head = local_git(root, "rev-parse", "--verify", "HEAD^{commit}")
    branch = local_git(root, "symbolic-ref", "--quiet", "HEAD")
    fmt = "%(upstream)%09%(upstream:track,nobracket)"
    line = local_git(root, "for-each-ref", "--format=" + fmt, branch) if branch else ""
    ref, _, tracking = (line or "").partition("\t")
    target = local_git(root, "rev-parse", "--verify", f"{ref}^{{commit}}") if ref else None
    return head, ref or None, target, tracking


def checkout_dirty(root):
    # Status skips files Git was told to assume unchanged or absent. Only a plain "H" is watched.
    watched = local_git(root, "ls-files", "-v", "-z", raw=True)
    if watched is None or any(row and not row.startswith(b"H ") for row in watched.split(b"\0")):
        return None
    keys = local_git(root, "config", "-z", "--name-only", "--get-regexp",
                     r"^filter\..*\.(clean|process)$", missing=True, raw=True)
    if keys is None:
        return None
    drivers = {key[7:].rsplit(b".", 1)[0] for key in keys.split(b"\0") if key}
    filtered, overrides = set(), []
    if drivers:
        paths = local_git(root, "ls-files", "-z", raw=True)
        if paths is None:
            return None
        attrs = local_git(root, "check-attr", "-z", "--stdin", "filter", data=paths, raw=True)
        if attrs is None:
            return None
        fields = attrs.split(b"\0")
        filtered = {path for path, driver in zip(fields[::3], fields[2::3]) if driver in drivers}
        # Disable drivers for status. Filtered paths need separate evidence.
        for driver in sorted(drivers):
            for setting in (b"clean", b"process", b"required"):
                overrides.append(b"--config-env=filter." + driver + b"." + setting + b"=TITUSKIRCH_NO_FILTER")
    changes = local_git(root, *overrides, "status", "--porcelain", "-z", "-unormal",
                        "--no-renames", "--ignore-submodules=all", raw=True)
    if changes is None:
        return None
    for row in changes.split(b"\0"):
        if row and (not row.startswith(b" ") or row[1:2] == b"D" or row[3:] not in filtered):
            return True
    return None if filtered else False


def checkout_freshness(root):
    evidence = checkout_revisions(root)
    head, ref, target, tracking = evidence
    dirty, date, status = checkout_dirty(root), None, "unknown"
    if head and target:
        if head == target:
            status = "current"
        elif tracking.startswith("behind "):
            status = "behind"
        elif tracking.startswith("ahead "):
            if ", behind " not in tracking:
                status = "ahead"
            elif local_git(root, "rev-parse", "--is-shallow-repository") == "false":
                status = "diverged"
        log = local_git(root, "reflog", "show", "-1", "--date=iso-strict", "--format=%H%x09%gD", ref)
        if log and log.startswith(target + "\t"):
            date = log.partition("@{")[2][:-1] or None
    if checkout_revisions(root) == evidence:
        return notice(root, status, head, target, ref, date, dirty)
    return notice(root)


def fingerprint(manifest):
    return hashlib.sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()


def release_freshness(copy):
    generation = copy.parent
    data = receipt(generation) if (generation / ".complete").is_file() else None
    if not data:
        return notice(copy)
    scope, entries, _ = data
    activation = scope / copy.name
    expected = entries.get(copy.name)
    if link_destination(activation) != copy or not isinstance(expected, dict) or "SKILL.md" not in expected:
        return notice(copy)
    source = generation / RECEIPT
    date = datetime.fromtimestamp(source.stat().st_mtime, timezone.utc).isoformat()
    observed = snapshot(copy)
    if link_destination(activation) != copy or receipt(generation) != data:
        return notice(copy)
    status = "pinned" if observed == expected else "mismatch"
    return notice(copy, status, fingerprint(observed), fingerprint(expected), str(source), date)


NEXT_STEP = {
    "ahead": "Review local commits before refreshing.",
    "behind": "Review local changes before any fast-forward.",
    "diverged": "Compare both histories before changing revisions.",
    "mismatch": "Run doctor before restoring the release.",
    "unknown": "Check the source or tracking data.",
}


def notice(copy, status="unknown", observed=None, intended=None, source=None, date=None, dirty=None):
    next_step = NEXT_STEP.get(status)
    if status == "current" and dirty:
        next_step = "Review local changes before refreshing."
    return dict(copy=str(copy), status=status, observed=observed, intended=intended, source=source,
                evidenceAt=date, dirty=dirty, nextStep=next_step,
                mismatch=status in ("ahead", "behind", "diverged", "mismatch"))


def lock_entry(file, name):
    """One skill recorded by the skills.sh CLI, read as data."""
    try:
        entry = json.loads(file.read_text())["skills"][name]
        return entry if isinstance(entry, dict) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def contents(path, skip="__pycache__"):
    """Regular files of one copy, by default without interpreter caches. A link proves nothing."""
    found = {}
    for item in sorted(path.iterdir()):
        if item.is_symlink() or not (item.is_dir() or item.is_file()):
            raise InspectionError(f"{item}: expected a regular file or directory")
        if item.name != skip:
            found[item.name] = contents(item, skip) if item.is_dir() else item
    return found


def git_id(kind, data):
    return hashlib.sha1(b"%s %d\0" % (kind, len(data)) + data).digest()


def tree_hash(found):
    """The Git tree ID a global lock records when GitHub supplied it."""
    lines = []
    for name, item in found.items():
        if isinstance(item, dict):
            lines.append((name.encode() + b"/", b"40000 ", tree_hash(item)))
        else:
            data = item.read_bytes()
            mode = b"100755 " if item.stat().st_mode & 0o100 else b"100644 "
            lines.append((name.encode(), mode, git_id(b"blob", data)))
    return git_id(b"tree", b"".join(mode + name.rstrip(b"/") + b"\0" + digest for name, mode, digest in sorted(lines)))


def content_hash(found):
    """The digest the CLI records otherwise, over names and normalized contents."""
    def flat(found, prefix=b""):
        for name, item in found.items():
            if isinstance(item, dict):
                yield from flat(item, prefix + name.encode() + b"/")
            else:
                yield prefix + name.encode(), item.read_bytes()

    digest = hashlib.sha256()
    for name, data in sorted(flat(found)):
        if b"\0" not in data:
            data = data.replace(b"\r\n", b"\n")
        digest.update(name + b"\0" + str(len(data)).encode() + b"\0" + data)
    return digest.digest()


HASHES = {40: tree_hash, 64: content_hash}


@lru_cache
def listed(folder):
    """Names in a folder and whether each is a folder. Another user's folder is no place to update."""
    try:
        with os.scandir(folder) as found:
            return {item.name: item.is_dir() for item in found}
    except (FileNotFoundError, NotADirectoryError):
        return {}
    except OSError as error:
        if folder.stat().st_uid != os.getuid():
            return {}
        raise InspectionError(f"{folder} cannot be read") from error


def subfolders(folder):
    return [folder / name for name, inner in sorted(listed(folder).items()) if inner]


def inventory(root, name):
    """Every copy one update command would replace in this scope. Raises if one could be missed."""
    parents = [root, root / "agent", root / "data"] if root != Path.home() else []
    parents += [item for item in subfolders(root / "agent/subagents")] if parents else []
    level = [item for item in subfolders(root) if item.name.startswith(".")]
    for _ in range(3):
        # Plugins and caches below this scope belong to others. Its own path says nothing.
        level = [item for item in level if item.name not in ("plugins", ".cache", ".git")]
        parents += level
        level = [child for item in level for child in subfolders(item)]
    if root == Path.home():
        for key, value in os.environ.items():
            if key.endswith(("_HOME", "_DIR")) and value:
                # The CLI trims these and reads a relative one from wherever it runs.
                if not os.path.isabs(value) or value != value.strip().strip("\ufeff"):
                    raise InspectionError(f"{key} is no absolute path, so a client folder is unknown")
                folder = Path(os.path.normpath(value))
                parents += [folder, *subfolders(folder)]
    folders = dict.fromkeys(parent / "skills" for parent in parents)
    return [folder / name for folder in folders if name in listed(folder)]


def skills_cli(entry):
    """What the skills.sh CLI recorded about this copy, or None."""
    folder, home = entry.parent, Path.home()
    for root in folder.parents:
        file = root / "skills-lock.json"
        found = lock_entry(file, folder.name)
        if found:
            return "skills-project", root, file, found, "computedHash"
    if folder.resolve() not in map(Path.resolve, inventory(home, folder.name)):
        return None
    state = os.environ.get("XDG_STATE_HOME")
    file = (Path(state) / "skills" if state else home / ".agents") / ".skill-lock.json"
    found = lock_entry(file, folder.name)
    return found and ("skills-global", home, file, found, "skillFolderHash")


def unproven(kind, root, file, folder, compute, expected):
    """Why one update command could lose something in this scope. It replaces every copy of a name."""
    own = root / ".agents/skills" / folder.name
    if kind == "skills-project" and (root == Path.home() or root.resolve() not in file.resolve().parents):
        return f"{file} is shared with another scope"
    copies = inventory(root, folder.name)
    if folder.parent.resolve() not in [path.parent.resolve() for path in copies]:
        return f"{folder} is no place the skills CLI updates in {root}"
    for path in copies:
        real = path.resolve()
        if root.resolve() not in real.parents:
            return f"{path} leads out of {root}"
        if path.is_symlink() and (path == own or real != own.resolve()):
            return f"{path} is a link that the update would replace"
        try:
            if compute(contents(real)).hex() != expected:
                return f"{path} differs from its recorded hash"
        except OSError:
            return f"{path} cannot be read"
    return None


def from_suite(source, kind=None, url=None):
    """Whether recorded addresses name this suite's repository. None without a record."""
    if not isinstance(source, str) or not source:
        return None
    short = kind == "github" and source.lower() == SOURCE
    return bool((short or SUITE_URL.fullmatch(source)) and (url is None or SUITE_URL.fullmatch(str(url))))


def published(origin):
    """Whether a receipt names a commit and branch of this suite's repository."""
    return from_suite(origin.get("source")) if origin.get("ref") and origin.get("commit") else None


def installed(kind, scope=None, source=None, ref=None, commit=None, suite=None, hold="its origin or edits cannot be proven"):
    """Only a copy without a hold may be updated unasked. Each caller has to clear it with evidence."""
    hold = "another source" if suite is False else hold or (None if suite else "no recorded origin")
    return dict(type=kind, scope=scope and str(scope), source=source, ref=ref, commit=commit, suite=suite, hold=hold)


def upstream(root):
    """The remote of the checked-out branch and the address Git really fetches from."""
    branch = local_git(root, "symbolic-ref", "--quiet", "HEAD")
    remote = local_git(root, "for-each-ref", "--format=%(upstream:remotename)", branch) if branch else None
    return local_git(root, "remote", "get-url", remote or "origin")


def assess(entry, copy, root):
    """How this copy was installed decides how it may be updated. Never guess it."""
    plugins = [os.environ.get("CLAUDE_CONFIG_DIR", ""), str(Path.home() / ".claude")]
    if any(base and str(copy).startswith(str(Path(base).resolve() / "plugins") + os.sep) for base in plugins):
        return notice(copy) | {"installation": installed("plugin")}
    if root:
        found, url = checkout_freshness(root), upstream(root)
        hold = ("local changes or an unreadable status" if found["dirty"] is not False
                else None if found["status"] in ("behind", "current") else found["status"])
        return found | {"installation": installed(
            "linked", root, url, found["source"], found["observed"], from_suite(url), hold)}
    found = release_freshness(copy)
    if found["status"] != "unknown":
        scope, _, origin = receipt(copy.parent)
        return found | {"installation": installed(
            "managed", scope, origin.get("source"), origin.get("ref"), origin.get("commit"), published(origin),
            None if found["status"] == "pinned" else "edited locally")}
    record = skills_cli(entry)
    if not record:
        return found | {"installation": installed("manual")}
    kind, scope, file, data, field = record
    expected, compute = data.get(field), None
    if isinstance(expected, str) and re.fullmatch("[0-9a-f]+", expected):
        compute = HASHES.get(len(expected))
    if compute:
        observed = compute(contents(copy)).hex()
        found = notice(copy, "pinned" if observed == expected else "mismatch", observed, expected, str(file),
                       data.get("updatedAt")) | {"nextStep": None}
        hold = unproven(kind, scope, file, entry.parent, compute, expected)
    else:
        hold = "no recorded hash"
    return found | {"installation": installed(
        kind, scope, data.get("source"), data.get("ref"), data.get("commit"),
        from_suite(data.get("source"), data.get("sourceType"), data.get("sourceUrl")), hold)}


def freshness(args):
    assessments = {}
    for entry in args.loaded:
        copy = entry.parent
        try:
            loaded = entry.resolve(strict=True)
            copy = loaded.parent
            root = checkout_for(loaded)
            copy = root or copy
            if root and copy in assessments:
                continue
            found = assess(entry, copy, root)
        except (InspectionError, OSError, RuntimeError, ValueError) as error:
            reason = {"hold": str(error)} if isinstance(error, InspectionError) else {}
            found = notice(copy) | {"installation": installed("unknown", **reason)}
        # Several aliases can load one copy. One that holds is enough.
        if copy not in assessments or found["installation"]["hold"]:
            assessments[copy] = found
    print(json.dumps(list(assessments.values())))
    return 0


def relink(folder, source):
    """Give one linked skill its current parts. Never add a skill or touch foreign entries."""
    if not (source / "SKILL.md").is_file():
        return "is no longer part of the release"
    if folder.is_symlink() or folder == source:
        return None
    if any(link_destination(item) != source / item.name for item in folder.iterdir()):
        return "holds entries of its own"
    for item in folder.iterdir():
        if not item.exists():
            item.unlink()
    for item in source.iterdir():
        if item.name != "evals" and not present(folder / item.name):
            (folder / item.name).symlink_to(item)
    return None


def linked_source(entry):
    """The skill folder one linked entry stands for, also when the release dropped it."""
    file = link_destination(entry)
    return link_destination(entry.parent) or (file.parent if file else entry.parent)


def forward(args):
    """Fast-forward one linked checkout to its fetched upstream, or leave it alone."""
    sources = {entry.parent: linked_source(entry) for entry in args.loaded}
    root, *others = {checkout_root(source) for source in sources.values()}
    found = assess(args.loaded[0], root, root)
    lock = local_git(root, "rev-parse", "--absolute-git-dir")
    reason = ("the entries belong to several checkouts" if others
              else "not a linked checkout of this suite"
              if not found["installation"]["suite"] or local_git(root, "rev-parse", "--show-prefix") != ""
              else "an agent works in this checkout" if not lock or present(Path(lock, "tituskirch-skills/work/tree.lock"))
              else found["installation"]["hold"])
    if not reason and found["status"] == "behind":
        env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
        if subprocess.run(["git", "merge", "--ff-only", "--no-overwrite-ignore", "--quiet", found["intended"]],
                          cwd=root, env=env, capture_output=True, check=False).returncode:
            reason = "Git refused the fast-forward"
    if reason:
        print(f"Left {root} alone: {reason}.")
        return 1
    print(f"{root} is current at {found['intended']}.")
    left = [(folder, relink(folder, source)) for folder, source in sources.items()]
    for folder, reason in left:
        if reason:
            print(f"Left {folder} alone: it {reason}.")
    return int(any(reason for _, reason in left))


def entry_state(target, scope):
    if not present(target):
        return None, None
    link = os.readlink(target) if target.is_symlink() else None
    path = Path(os.path.abspath(target.parent / link)) if link else None
    data = receipt(path.parent, scope) if path and path.name == target.name else None
    if data and target.name in data[1]:
        expected = data[1][target.name]
        if path.is_dir() and snapshot(path) == expected:
            info = target.lstat()
            return (info.st_dev, info.st_ino, link), expected
        raise InspectionError(f"{target}: managed entry was locally modified")
    raise InspectionError(f"{target}: foreign or unproven installation")


def generation_issues(scope, selected):
    generations = sorted(scope.parent.glob(generation_prefix(scope) + "*"))
    for generation in generations:
        data = receipt(generation, scope)
        if not data:
            continue
        entries = data[1]
        names = [name for name in entries if NAME.fullmatch(name)]
        complete = (generation / ".complete").is_file()
        if not complete and not any(link_destination(scope / name) == generation / name for name in names):
            continue
        for name in (name for name in names if not selected or name in selected):
            target = scope / name
            if not present(target):
                yield f"{name}: missing from {scope}; reinstall {generation} or the original release."
                continue
            expected = entries[name]
            if complete and link_destination(target) != generation / name:
                available = (is_provider(target) if "capabilities.tsv" in expected
                             else all((target / file).is_file() for file in ("SKILL.md", "dependencies.tsv")))
                if not available:
                    yield f"{name}: expected entry is incomplete in {scope}; restore a complete release."
                continue
            try:
                state, current = entry_state(target, scope)
            except InspectionError:
                if complete:
                    yield (f"{name}: damaged managed entry in {scope}; restore the original release "
                           "or set aside the owned link and reinstall.")
                    continue
                state, current = None, None
            if not complete and current != expected:
                # A completed successor counts as a deliberate replacement.
                prior = Path(state[2]).parent if state else None
                if not prior or not (prior / ".complete").is_file() or prior.stat().st_mtime_ns < generation.stat().st_mtime_ns:
                    yield f"{name}: incomplete activation in {scope}; resume or restore an earlier complete release."


def closure(selected, source, roots, scopes):
    # Siblings come from the release. External skills must already be visible.
    options = ("--external-roots", "\n".join(map(str, scopes)))
    needed = set()
    workflows = set()
    if not selected:
        raise InspectionError("release contains no selected skills")
    for name in selected:
        if name not in source or is_provider(source[name]):
            raise InspectionError(f"{name}: skill missing from the release")
        healthy, result = check_skill(source[name], name, roots, options)
        if not healthy:
            raise InspectionError(f"{name} in release: {result}")
        print(f"Workflow {name}")
        for line in binding_report(result):
            print(line)
        for key, workflow in binding_entries(result):
            if workflow:
                workflows.add(key)
            if workflow or key in source:
                needed.add(key)
    ordered = {}

    def order(name):
        if name in ordered:
            return
        if name not in source:
            raise InspectionError(f"{name}: validated entry missing from the release")
        path = source[name]
        for row in rows(path / "dependencies.tsv"):
            if row[0] == "required" and row[1] in needed:
                order(row[1])
            elif row[0] == "core" and row[3] == "shared" and row[4] in needed:
                order(row[4])
        ordered[name] = path

    for name in sorted(needed):
        order(name)
    return ordered, workflows


def preflight(scope, desired):
    if scope.resolve() != scope:
        raise InspectionError(f"{scope}: use the physical skills directory for writes")
    entries(scope)
    changes = {}
    conflicts = []
    for name, source in desired.items():
        try:
            before, installed = entry_state(scope / name, scope)
        except InspectionError as error:
            conflicts.append(str(error))
            continue
        manifest = snapshot(source, omit_evals=True)
        if installed != manifest:
            changes[name] = (source, before, manifest)
    if conflicts:
        raise InspectionError("\n".join(conflicts))
    if changes:
        parent = scope
        while not parent.exists():
            parent = parent.parent
        if not (os.access(parent, os.W_OK | os.X_OK)
                and (not scope.exists() or os.access(scope.parent, os.W_OK | os.X_OK))):
            raise InspectionError(f"{scope}: destination or staging directory is not writable")
        if scope.exists() and scope.stat().st_dev != scope.parent.stat().st_dev:
            raise InspectionError(f"{scope}: activation and staging must be on the same filesystem")
    return changes


def validate_candidate(scopes, workflows, replacements):
    options = []
    for name, replacement in replacements.items():
        options.extend(("--substitute", str(scopes[0] / name), str(replacement)))
    for path in workflows:
        candidate = replacements.get(path.name, path) if path.parent == scopes[0] else path
        healthy, result = check_skill(candidate, path.name, scopes, options)
        if not healthy:
            raise InspectionError(result)


def affected_workflows(scopes, changes):
    affected = {}
    for root in scopes:
        for path in entries(root):
            if not is_skill(path):
                continue
            healthy, result = check_skill(path, path.name, scopes)
            if not healthy:
                continue
            names = {name for name, _ in binding_entries(result)}
            if names.intersection(changes):
                affected[path] = names
                print(f"Current workflow {path.name} ({path})")
                for line in binding_report(result):
                    print(line)
    return affected


def verify_step(scopes, protected, replacement, name, workflow):
    workflows = [path for path, names in protected.items() if name in names]
    if workflow:
        path = scopes[0] / name
        if path not in workflows:
            workflows.append(path)
    validate_candidate(scopes, workflows, replacement)


def check_activation_order(scopes, protected, replacements, selected):
    overlay = {}
    for name, candidate in replacements.items():
        overlay[name] = candidate
        verify_step(scopes, protected, overlay, name, name in selected)


def registry_view(scopes):
    return {path: observe(path) for scope in scopes for path in entries(scope)}


def observe(path):
    info = path.lstat()
    evidence = [info.st_dev, info.st_ino, info.st_mtime_ns, info.st_ctime_ns]
    for name in ("SKILL.md", "dependencies.tsv", "capabilities.tsv"):
        file = path / name
        if file.is_file():
            info = file.stat()
            evidence.extend((info.st_dev, info.st_ino, info.st_mtime_ns, info.st_ctime_ns))
    return evidence


def committed(root, commit, source, copy):
    """Whether a copy holds exactly the files of this commit, compared byte by byte. Fixtures stay out."""
    path = source.resolve().relative_to(root).as_posix()
    listing = local_git(root, "ls-tree", "-z", f"{commit}:{path}", raw=True)
    lines = []
    for row in (listing or b"").split(b"\0")[:-1]:
        about, name = row.split(b"\t", 1)
        mode, _, digest = about.split()
        if name != b"evals":
            lines.append(mode.lstrip(b"0") + b" " + name + b"\0" + bytes.fromhex(digest.decode()))
    found = {name: item for name, item in contents(copy, None).items() if name != "evals"}
    return bool(lines) and git_id(b"tree", b"".join(lines)) == tree_hash(found)


def release_origin(copies):
    """Where a suite checkout got the published commit whose files every copy holds, or nothing."""
    roots = {local_git(source, "rev-parse", "--show-toplevel") for source in copies}
    root = roots.pop()
    if roots or not root or not from_suite(upstream(root)):
        return {}
    # Only a commit its upstream already has is published.
    found = checkout_freshness(root)
    ref = local_git(root, "for-each-ref", "--format=%(upstream:remoteref)", local_git(root, "symbolic-ref", "HEAD") or "none")
    if (found["status"] not in ("current", "behind") or not ref
            or not all(committed(root, found["observed"], *pair) for pair in copies.items())):
        return {}
    return {"source": upstream(root), "ref": ref.removeprefix("refs/heads/"), "commit": found["observed"]}


def undecided(scope, changes, named):
    """What a plan would change beyond the skills it names."""
    def branch(origin):
        return origin["ref"] if published(origin) else None

    def ref(name):
        copy = link_destination(scope / name)
        return branch((copy and receipt(copy.parent) or [{}])[-1])

    updated = [name for name in named if present(scope / name)]
    others = {name: change for name, change in changes.items() if name not in named}
    # An unnamed copy may change only between proven, equal origins. Unknown never equals unknown.
    origins = {branch(release_origin({source: source for source, _, _ in changes.values()})),
               *map(ref, updated)} if others else set()
    return {name: "has another or no proven origin" if before else "is not installed"
            for name, (_, before, _) in others.items()
            if (origins != {ref(name)} or None in origins if before else updated)}


def apply(scope, changes, scopes, workflows, selected, protected, registry):
    expected = {name: change[2] for name, change in changes.items()}
    activated = []
    try:
        scope.mkdir(parents=True, exist_ok=True)
        scope_info = scope.stat()
        generation = Path(tempfile.mkdtemp(prefix=generation_prefix(scope), dir=scope.parent))
        for name, (source, _, manifest) in changes.items():
            shutil.copytree(source, generation / name,
                            ignore=lambda directory, _: {"evals"} if Path(directory) == source else set())
            if snapshot(generation / name) != manifest:
                raise InspectionError(f"{name}: release changed while being staged")
        replacements = {name: generation / name for name in changes}
        validate_candidate(scopes, workflows, replacements)
        origin = release_origin({source: generation / name for name, (source, _, _) in changes.items()})
        (generation / RECEIPT).write_text(json.dumps({
            "version": 1, "scope": str(scope), "entries": expected, "origin": origin
        }))
        for name, (_, before, manifest) in changes.items():
            target = scope / name
            staged = generation / name
            temporary = generation / ".activate"
            if before is not None:
                temporary.symlink_to(staged)
            if not staged.is_dir():
                raise InspectionError(f"{name}: staged entry changed before activation")
            verify_step(scopes, protected, {name: staged}, name, name in selected)
            current_scope = scope.stat()
            if (scope.resolve() != scope or not os.path.samestat(scope_info, current_scope)
                    or registry_view(scopes) != registry
                    or entry_state(target, scope)[0] != before):
                raise InspectionError(f"{target}: preconditions changed")
            if not staged.is_dir() or snapshot(staged) != manifest:
                raise InspectionError(f"{name}: staged entry changed before activation")
            if before is None:
                target.symlink_to(staged)
            else:
                temporary.replace(target)
            activated.append(name)
            registry[target] = observe(target)
            print(f"Activated {name}", flush=True)
        (generation / ".complete").touch()
    except (InspectionError, OSError, ValueError, KeyboardInterrupt) as error:
        reason = "interrupted" if isinstance(error, KeyboardInterrupt) else error
        print(f"Apply stopped in {scope}: {reason}", file=sys.stderr)
        print("Activated: " + (", ".join(activated) or "none"), file=sys.stderr)
        print("Pending: " + (", ".join(name for name in changes if name not in activated) or "none"), file=sys.stderr)
        print(f"Run doctor, then rerun the same plan. Prior owned releases: {scope.parent}.", file=sys.stderr)
        return 1
    return 0


def install(args):
    scope = args.scope
    scopes = [scope, *args.additional_scope]
    releases = scope.parent / (generation_prefix(scope) + "*")
    print(f"Install scope {scope}; staged releases under {releases}")
    try:
        source = release_entries(args.source)
        named = sorted(source) if args.all else args.skill
        desired, selected = closure([name for name in named if name not in source or not is_provider(source[name])],
                                    source, args.source, scopes)
        if args.all:
            for name, path in sorted(source.items()):
                desired.setdefault(name, path)
        registry = registry_view(scopes)
        changes = preflight(scope, desired)
        for name in sorted(desired.keys() - selected):
            print(*provider_report(desired[name]), sep="\n")
        replacements = {name: change[0] for name, change in changes.items()}
        protected = affected_workflows(scopes, changes) if changes else {}
        workflows = sorted(set(protected) | {scope / name for name in selected})
        validate_candidate(scopes, workflows, replacements)
        if protected:
            check_activation_order(scopes, protected, replacements, selected)
    except InspectionError as error:
        print(f"Plan blocked: {error}. Keep existing entries and choose a compatible release or another scope.",
              file=sys.stderr)
        return 1
    for name, (_, before, _) in changes.items():
        print(f"{'update' if before else 'install'} {name}")
    open_names = undecided(scope, changes, named)
    for name, reason in open_names.items():
        print(f"Decide first: {name} {reason}. Add --skill {name} to include it.")
    if not changes:
        print("No changes.")
    elif args.apply and open_names:
        print("Plan blocked by open decisions. Nothing was changed.", file=sys.stderr)
        return 1
    elif args.apply:
        return apply(scope, changes, scopes, workflows, selected, protected, registry)
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("doctor", "install", "freshness", "forward"))
    parser.add_argument("--scope", type=scoped_path)
    parser.add_argument("--loaded", type=scoped_path, action="append", default=[])
    parser.add_argument("--additional-scope", action="append", default=[], type=scoped_path)
    select = parser.add_mutually_exclusive_group()
    select.add_argument("--skill", type=skill_name, action="append", default=[])
    select.add_argument("--all", action="store_true")
    parser.add_argument("--source", type=scoped_path, action="append", default=[])
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.operation in ("freshness", "forward"):
        if (not args.loaded or any(path.name != "SKILL.md" for path in args.loaded) or args.scope or args.additional_scope
                or args.source or args.skill or args.all or args.apply):
            parser.error(f"{args.operation} accepts only --loaded paths to SKILL.md")
    elif args.scope is None or args.loaded:
        parser.error("doctor and install need --scope and do not accept --loaded")
    if args.operation == "install" and not (args.source and (args.skill or args.all)):
        parser.error("install needs --source and either --skill or --all")
    if args.operation == "doctor" and (args.source or args.apply or args.all):
        parser.error("doctor only accepts scope and skill selection")
    try:
        if args.scope and not CHECK.is_file():
            raise InspectionError("restore the standalone setup folder and its dependency checker")
        return {"doctor": doctor, "install": install, "freshness": freshness, "forward": forward}[args.operation](args)
    except INSPECTION_ERRORS as error:
        print(f"Inspection incomplete: {error}", file=sys.stderr)
        return 2


def skill_name(value):
    if not NAME.fullmatch(value):
        raise argparse.ArgumentTypeError("expected a skill name")
    return value


if __name__ == "__main__":
    sys.exit(main())
