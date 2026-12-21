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
from pathlib import Path


CHECK = Path(__file__).with_name("check-dependencies.sh")
NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
RECEIPT = "tituskirch-installation.json"


class InspectionError(Exception):
    pass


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
    return present(path / "capabilities.tsv") and not is_skill(path)


def rows(path):
    if not path.is_file():
        return []
    return [line.split("\t") for line in path.read_text().splitlines()]


def check(path, scopes, extra=()):
    command = ["sh", str(CHECK), str(path), *extra]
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
        if kind in ("shared", "standalone"):
            yield (f"  {chain}: requires {version}, offers {versions(Path(path), capability)} "
                   f"at {path} ({kind})")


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
    for scope in scopes:
        try:
            visible[scope] = registry_view([scope])
        except (InspectionError, OSError) as error:
            print(f"{scope}: inspection incomplete ({error})")
            incomplete = True
    paths = [path for view in visible.values() for path in view]
    providers = [path for path in paths if is_provider(path)]
    installed = [path for path in paths if path not in providers
                 and (path.name == args.skill if args.skill else suite_workflow(path))]
    healthy = True
    inspected = {}

    def probe(path):
        if path in providers:
            return True, provider_report(path), []
        return inspect_skill(path, scopes)

    for path in [*providers, *installed]:
        try:
            inspected[path] = probe(path)
        except (InspectionError, OSError, ValueError) as error:
            print(f"{path.name}: inspection incomplete ({error})")
            incomplete = True
    # Compare complete checker plans, including checksums of the files they bind.
    for path, observation in inspected.items():
        try:
            if probe(path) != observation:
                raise InspectionError("dependency evidence changed")
            runnable, report, _ = observation
            print(*report, sep="\n")
            healthy = healthy and runnable
        except (InspectionError, OSError, ValueError) as error:
            print(f"{path.name}: inspection incomplete ({error}). Run doctor again.")
            incomplete = True
    problems = []
    for scope, view in visible.items():
        try:
            problems.extend(generation_issues(scope.resolve(), args.skill))
            if registry_view([scope]) != view:
                raise InspectionError("the registry changed while it was inspected")
        except (InspectionError, OSError, ValueError) as error:
            print(f"{scope}: inspection incomplete ({error}). Run doctor again.")
            incomplete = True
    if problems:
        print(*problems, sep="\n")
    elif not installed:
        print(f"{args.skill or 'Skills'} missing. Install the selected distribution into the intended scope.")
    if not healthy or problems:
        print("Repair the named scope with a compatible distribution, or restore a complete standalone installation.")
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
    if generation.is_symlink() or not file.is_file() or file.is_symlink():
        return None
    info = generation.stat()
    if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
        return None
    payload = json.loads(file.read_text())
    if not isinstance(payload, dict) or not isinstance(payload.get("scope"), str):
        return None
    scope = scope if scope is not None else Path(payload["scope"])
    if (generation.parent == scope.parent and generation.name.startswith(generation_prefix(scope))
            and payload.get("version") == 1 and payload.get("scope") == str(scope)
            and isinstance(payload.get("entries"), dict)):
        return payload
    return None


def link_destination(path):
    if path.is_symlink():
        return Path(os.path.abspath(path.parent.resolve() / os.readlink(path)))
    return None


def git_read(root, *args):
    env = os.environ.copy()
    for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE",
                "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE"):
        env.pop(key, None)
    env.update(GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="")
    try:
        return subprocess.run(
            ["git", "--no-optional-locks", "--no-replace-objects", "-C", str(root),
             "-c", "core.fsmonitor=false", *args],
            env=env, text=True, errors="replace", capture_output=True, timeout=5, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def git_value(root, *args):
    result = git_read(root, *args)
    return result.stdout.strip() if result is not None and result.returncode == 0 else None


def checkout_for(loaded):
    if len(loaded.parents) < 4 or loaded.parents[2].name != "skills":
        return None
    root = loaded.parents[3]
    top = git_value(root, "rev-parse", "--show-toplevel")
    if top and Path(top).resolve() == root:
        if git_value(root, "cat-file", "-t", f"HEAD:{loaded.relative_to(root).as_posix()}") == "blob":
            return root
    return None


def unknown_freshness(copy):
    return dict(copy=str(copy), status="unknown", observed=None, intended=None, source=None,
                evidenceAt=None, dirty=None, mismatch=False,
                nextStep="Identify the source or release for this loaded copy.")


def checkout_revisions(root):
    head = git_value(root, "rev-parse", "--verify", "HEAD^{commit}")
    branch = git_value(root, "symbolic-ref", "--quiet", "HEAD")
    ref = (git_value(root, "for-each-ref", "--format=%(upstream)", branch) or None) if branch else None
    upstream = git_value(root, "rev-parse", "--verify", f"{ref}^{{commit}}") if ref else None
    return head, ref, upstream


def checkout_freshness(root):
    result = unknown_freshness(root)
    observed, ref, intended = checkout_revisions(root)
    filters = git_read(root, "config", "--name-only", "--get-regexp", r"^filter\..*\.(clean|process)$")
    # Status can run clean filters. Leave dirty state unknown when one is configured.
    dirty = None
    if filters is not None and filters.returncode == 1:
        status = git_value(root, "status", "--porcelain", "--untracked-files=normal", "--ignore-submodules=all")
        dirty = None if status is None else bool(status)
    result.update(observed=observed, source=ref, intended=intended, dirty=dirty,
                  nextStep="Check the configured upstream and refresh its tracking data explicitly.")
    if observed and intended:
        log = git_value(root, "reflog", "show", "-1", "--date=iso-strict", "--format=%H%x09%gD", ref)
        if log:
            sha, _, selector = log.partition("\t")
            if sha == intended and (stamp := re.fullmatch(r".+@\{(.+)\}", selector)):
                result["evidenceAt"] = stamp[1]
        if observed == intended:
            result.update(status="current", nextStep=None)
        else:
            counts = git_value(root, "rev-list", "--left-right", "--count", f"{observed}...{intended}")
            if counts and re.fullmatch(r"\d+\s+\d+", counts):
                ahead, behind = map(int, counts.split())
                if ahead and behind:
                    if git_value(root, "rev-parse", "--is-shallow-repository") == "false":
                        result.update(status="diverged", mismatch=True,
                                      nextStep="Inspect both histories and preserve local work before choosing a revision.")
                elif behind:
                    result.update(status="behind", mismatch=True,
                                  nextStep="Review local changes and explicitly fast-forward if the upstream is intended.")
                elif ahead:
                    result.update(status="ahead", mismatch=True,
                                  nextStep="Review the local commits before changing this checkout.")
    if dirty and result["nextStep"] is None:
        result["nextStep"] = "Review local changes before refreshing the checkout."
    if checkout_revisions(root) != (observed, ref, intended):
        return unknown_freshness(root)
    return result


def release_freshness(copy):
    result = unknown_freshness(copy)
    generation = copy.parent
    if not generation.name.startswith(".tituskirch-"):
        return result
    try:
        data = receipt(generation)
        if not data or not (generation / ".complete").is_file():
            return result
        activation = Path(data["scope"]) / copy.name
        expected = data["entries"].get(copy.name)
        if link_destination(activation) != copy or not isinstance(expected, dict) or "SKILL.md" not in expected:
            return result
        receipt_path = generation / RECEIPT
        evidence_at = datetime.fromtimestamp(receipt_path.stat().st_mtime, timezone.utc).isoformat()
        observed = snapshot(copy)
        if link_destination(activation) != copy or receipt(generation) != data:
            return result
    except (InspectionError, OSError, RuntimeError, ValueError):
        return result

    def fingerprint(manifest):
        return hashlib.sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()

    same = observed == expected
    result.update(status="pinned" if same else "mismatch", observed=fingerprint(observed),
                  intended=fingerprint(expected), source=str(receipt_path), evidenceAt=evidence_at,
                  mismatch=not same,
                  nextStep=None if same else "Review doctor findings before restoring the selected release.")
    return result


def freshness(args):
    assessments = {}
    for entry in args.loaded:
        try:
            loaded = entry.resolve(strict=True)
            root = checkout_for(loaded)
        except (OSError, RuntimeError, ValueError):
            loaded, root = entry, None
        copy = root or loaded.parent
        if copy not in assessments:
            assessments[copy] = checkout_freshness(root) if root else release_freshness(copy)
    print(json.dumps(list(assessments.values())))
    return 0


def entry_state(target, scope):
    if not present(target):
        return None, None
    if target.is_symlink():
        link = os.readlink(target)
        path = Path(os.path.abspath(target.parent / link))
        generation = path.parent
        data = receipt(generation, scope)
        if path.name == target.name and data and target.name in data["entries"]:
            expected = data["entries"][target.name]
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
        names = [name for name in data["entries"] if NAME.fullmatch(name)]
        complete = (generation / ".complete").is_file()
        if not complete and not any(link_destination(scope / name) == generation / name for name in names):
            continue
        for name in names:
            if selected and name != selected:
                continue
            target = scope / name
            if not present(target):
                yield f"{name}: missing from {scope}; rerun the installation for {generation} or the original release."
            elif complete:
                if link_destination(target) == generation / name:
                    try:
                        entry_state(target, scope)
                    except InspectionError:
                        yield (f"{name}: damaged managed entry in {scope}; restore it from the original release "
                               "or move the confirmed owned link aside and reinstall.")
                else:
                    expected = data["entries"][name]
                    if "SKILL.md" in expected:
                        available = all((target / marker).is_file() for marker in ("SKILL.md", "dependencies.tsv"))
                    else:
                        available = is_provider(target)
                    if not available:
                        yield f"{name}: expected entry is incomplete in {scope}; restore it from a complete release."
            else:
                # An active incomplete release can be repaired from the original release.
                # Its completed successors count as a deliberate replacement.
                try:
                    state, current = entry_state(target, scope)
                except InspectionError:
                    state, current = None, None
                if current != data["entries"][name]:
                    previous = Path(state[2]).parent if state else None
                    if previous is None or not (previous / ".complete").is_file() or previous.stat().st_mtime_ns < generation.stat().st_mtime_ns:
                        yield f"{name}: incomplete activation in {scope}; resume with the original release or restore a complete earlier release."


def closure(selected, source, roots):
    needed = set()
    workflows = set()
    if not selected:
        raise InspectionError("release contains no selected skills")
    for name in selected:
        if name not in source or is_provider(source[name]):
            raise InspectionError(f"{name}: skill missing from the release")
        healthy, result = check_skill(source[name], name, roots, ("--scope-only",))
        if not healthy:
            raise InspectionError(f"{name} in release: {result}")
        print(f"Workflow {name}")
        for line in binding_report(result):
            print(line)
        for row in result.splitlines():
            kind, key, file, *_ = row.split("\t")
            path = Path(file)
            if kind == "skill":
                needed.add(key)
                workflows.add(key)
            elif kind == "file" and path.name == "capabilities.tsv" and path.parent.name in source:
                needed.add(path.parent.name)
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
    options = ["--scope-only"]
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
            names = set()
            for record in result.splitlines():
                kind, key, file, *_ = record.split("\t")
                if kind == "skill":
                    names.add(key)
                elif kind == "file" and Path(file).name == "capabilities.tsv":
                    names.add(Path(file).parent.name)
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
        (generation / RECEIPT).write_text(json.dumps({
            "version": 1, "scope": str(scope), "entries": expected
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
        print(f"Run doctor and rerun the same plan to finish. Previous owned releases are under {scope.parent}.", file=sys.stderr)
        return 1
    return 0


def install(args):
    scope = args.scope
    scopes = [scope, *args.additional_scope]
    print(f"Install scope {scope}; staged releases beside it under {scope.parent / (generation_prefix(scope) + '*')}")
    try:
        source = release_entries(args.source)
        selected = sorted(name for name, path in source.items() if not is_provider(path)) if args.all else [args.skill]
        desired, selected = closure(selected, source, args.source)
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
        print(f"Plan blocked: {error}. Preserve the existing entry and select a compatible release or a different scope.",
              file=sys.stderr)
        return 1
    for name, (_, before, _) in changes.items():
        print(f"{'update' if before else 'install'} {name}")
    if not changes:
        print("No changes.")
    elif args.apply:
        return apply(scope, changes, scopes, workflows, selected, protected, registry)
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("doctor", "install", "freshness"))
    parser.add_argument("--scope", type=scoped_path)
    parser.add_argument("--loaded", type=scoped_path, action="append", default=[])
    parser.add_argument("--additional-scope", action="append", default=[], type=scoped_path)
    select = parser.add_mutually_exclusive_group()
    select.add_argument("--skill", type=skill_name)
    select.add_argument("--all", action="store_true")
    parser.add_argument("--source", type=scoped_path, action="append", default=[])
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.operation == "freshness":
        if (not args.loaded or any(path.name != "SKILL.md" for path in args.loaded)
                or args.scope or args.additional_scope or args.source or args.skill or args.all or args.apply):
            parser.error("freshness only accepts one or more --loaded paths to SKILL.md")
        return freshness(args)
    if args.scope is None or args.loaded:
        parser.error("doctor and install need --scope and do not accept --loaded")
    if args.operation == "install" and not (args.source and (args.skill or args.all)):
        parser.error("install needs --source and either --skill or --all")
    if args.operation == "doctor" and (args.source or args.apply or args.all):
        parser.error("doctor only accepts scope and skill selection")
    try:
        if not CHECK.is_file():
            raise InspectionError("restore the standalone setup folder and its dependency checker")
        return doctor(args) if args.operation == "doctor" else install(args)
    except (InspectionError, OSError, ValueError) as error:
        print(f"Inspection incomplete: {error}", file=sys.stderr)
        return 2


def skill_name(value):
    if not NAME.fullmatch(value):
        raise argparse.ArgumentTypeError("expected a skill name")
    return value


if __name__ == "__main__":
    sys.exit(main())
