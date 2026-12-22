"""Read existing GitHub records. Only the projections below can leave this process."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime
from urllib.parse import parse_qs, quote, urlencode, urlsplit

UNKNOWN = "unknown"
SOURCES = ("dependabot", "code-scanning", "secret-scanning")
private_diagnostics = False


class Unavailable(Exception):
    pass


def require(ok):
    if not ok:
        raise ValueError()


def run(*cmd):
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GH_NO_UPDATE_NOTIFIER="1",
               GH_NO_EXTENSION_UPDATE_NOTIFIER="1", NO_COLOR="1")
    for key in ("GH_DEBUG", "DEBUG", "GH_FORCE_TTY", "GIT_TRACE", "GIT_TRACE2"):
        env.pop(key, None)
    capture = private_diagnostics and cmd[0] == "gh"
    return subprocess.run(cmd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE if capture else subprocess.DEVNULL, timeout=60)


def remote_path(remote, host):
    git = run("git", "remote", "get-url", "--all", "--", remote)
    require(not git.returncode)
    url = git.stdout.decode().rstrip("\r\n")
    match = re.fullmatch(r"(?:https://|ssh://git@|git@)([a-zA-Z0-9.-]+(?::\d+)?)[/:]"
                         r"([\w.-]+/[\w.-]+?)(?:\.git)?/?", url, re.ASCII)
    if not match or match[1].lower() != host or host == "gitlab.com":
        raise Unavailable()
    require(all(p not in (".", "..") for p in match[2].split("/")))
    return match[2]


def diagnose(error=b""):
    if not private_diagnostics:
        return
    resolver = os.path.join(os.path.dirname(__file__), "resolve-config.sh")
    try:
        message = subprocess.check_output(["sh", resolver, "--gh-error"], input=error,
                                          stderr=subprocess.DEVNULL, timeout=10).decode().strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        message = "gh CLI: unknown state, check network"
    print(message, file=sys.stderr)


def get(host, path):
    try:
        result = run("gh", "api", "--hostname", host, "--method", "GET", "--include", path)
    except FileNotFoundError:
        if private_diagnostics:
            print("Install missing gh", file=sys.stderr)
        raise
    except (OSError, subprocess.TimeoutExpired):
        diagnose()
        raise
    header, sep, body = result.stdout.replace(b"\r\n", b"\n").partition(b"\n\n")
    http = sep and header.startswith(b"HTTP/")
    if not http:
        diagnose(result.stderr)
    lines = header.decode().splitlines()
    status = int(lines[0].split()[1])
    headers = {}
    for line in lines[1:]:
        key, colon, value = line.partition(":")
        require(colon)
        headers.setdefault(key.lower(), []).append(value.strip())
    limited = "retry-after" in headers or "0" in headers.get("x-ratelimit-remaining", [])
    if private_diagnostics and http and (status != 200 or result.returncode):
        evidence = [f"HTTP {status}"]
        if status == 403 and limited:
            evidence.append("rate limited")
        reset = headers.get("x-ratelimit-reset", [])
        if len(reset) == 1:
            evidence.append("x-ratelimit-reset: " + reset[0])
        diagnose("\n".join(evidence).encode() + b"\n" + result.stderr)
    if status in (401, 403, 404, 410, 451) and not limited:
        raise Unavailable()
    require(sep and not result.returncode and status == 200 and
            headers.get("age", ["0"]) == ["0"] and "warning" not in headers)
    return json.loads(body), headers.get("link", [])


def pages(host, path, **filters):
    # Rebuild requests from the original endpoint and filters. Never follow an
    # arbitrary URL, lose the redaction flag or expose records from a failed list.
    seen, cursor, last = set(), {}, None
    while True:
        query = urlencode(dict(filters, per_page=100, **cursor))
        require(query not in seen)
        seen.add(query)
        batch, links = get(host, path + "?" + query)
        require(isinstance(batch, list) and (batch or len(seen) == 1))
        yield from batch
        cursor = {}
        for link in links:
            for field in link.split(","):
                match = re.fullmatch(r'<([^>]+)>;\s*rel="(next|first|prev|last)"', field.strip())
                require(match)
                if match[2] == "last":
                    value = parse_qs(urlsplit(match[1]).query).get("page", [])
                    require(last is None or value == last)
                    last = value
                if match[2] == "next":
                    require(not cursor and batch)
                    params = parse_qs(urlsplit(match[1]).query, strict_parsing=True)
                    for key in ("page", "after", "before"):
                        if key in params:
                            require(len(params[key]) == 1)
                            cursor[key] = params[key][0]
                    require(len(cursor) == 1)
                    if "page" in cursor:
                        require(cursor["page"] == str(len(seen) + 1))
        if not cursor:
            require(last is None or last == [str(len(seen))])
            return


def project(host, repo):
    data, _ = get(host, "repos/" + repo)
    require(data["full_name"] == repo and data["html_url"] == "https://" + host + "/" + repo)
    branch = data["default_branch"]
    require(isinstance(branch, str) and re.fullmatch("[a-zA-Z0-9._/-]+", branch))
    ref, _ = get(host, "repos/" + repo + "/git/ref/heads/" + quote(branch))
    head = ref["object"]["sha"]
    require(ref["ref"] == "refs/heads/" + branch and re.fullmatch("[a-f0-9]{40}", head))
    require(type(data["id"]) is int and data["id"] > 0)
    settings = data.get("security_and_analysis") or {}
    features = {"secret-scanning": "secret_scanning", "code-scanning": "code_security"}
    disabled = {s for s, k in features.items() if (settings.get(k) or {}).get("status") == "disabled"}
    return data["id"], ref["ref"], head, disabled


def unique(rows, key):
    seen = set()
    for row in rows:
        number = row[key]
        require(type(number) is int and number > 0 and number not in seen)
        seen.add(number)
        yield row


def processing(rows, ref, head):
    latest = {}
    for item in unique(rows, "id"):
        require(item["tool"]["name"] == "CodeQL" and item["ref"] == ref)
        category = item["category"]
        require(isinstance(category, str) and category and isinstance(item["error"], str))
        created = datetime.fromisoformat(item["created_at"].replace("Z", "+00:00"))
        require(created.tzinfo and re.fullmatch("[a-f0-9]{40}", item["commit_sha"]))
        key = (created, item["id"])
        if category not in latest or key > latest[category][0]:
            state = "error" if item["error"] else "warning" if item.get("warning") else "ok"
            latest[category] = key, dict(state=state, current=item["commit_sha"] == head)
    return {f"C{i}": latest[k][1] for i, k in enumerate(sorted(latest), 1)} or UNKNOWN


def token(value, pattern=r"[@a-zA-Z0-9_.+/-]{1,120}"):
    return value if isinstance(value, str) and re.fullmatch(pattern, value) else UNKNOWN


def severity(value):
    return token(value, "critical|high|medium|low")


def alerts(rows, source, ref):
    items, rules = {}, {}
    for row in unique(rows, "number"):
        number = row["number"]
        require(row["state"] == "open")
        if source == "secret-scanning":
            # Never keep secret alert metadata, even in protected mode.
            if row.get("secret") and not re.fullmatch(r"\*+", row["secret"]):
                raise Unavailable()
            items[number] = None
        elif source == "dependabot":
            dep, advisory = row["dependency"], row["security_advisory"]
            package = dep["package"]
            fix = row["security_vulnerability"].get("first_patched_version", {})
            items[number] = dict(package=token(package["name"]), ecosystem=token(package["ecosystem"]),
                                 scope=token(dep.get("scope"), "development|runtime"),
                                 severity=severity(advisory.get("severity")),
                                 advisory=token(advisory.get("ghsa_id"), "GHSA(-[a-z0-9]{4}){3}"),
                                 fix=None if fix is None else token(fix.get("identifier"), r"[0-9][a-zA-Z0-9.+_-]{0,80}"))
        else:
            require(row["most_recent_instance"]["ref"] == ref)
            rule = (row.get("tool", {}).get("name"), row["rule"].get("id"))
            group = rules.setdefault(rule, len(rules) + 1) if all(rule) else UNKNOWN
            items[number] = dict(group=group, severity=severity(row["rule"].get("security_severity_level")))
    return items


def work(rows, repo, groups):
    # Match locally so a tracker query never contains a finding or secret.
    matches = {source: {n: [] for n in group} for source, group in groups.items()}
    for row in unique(rows, "number"):
        number = row["number"]
        require(row["state"] in ("closed", "open"))
        text = (row["title"] + "\n" + (row["body"] or "")).casefold()
        for source, group in groups.items():
            for n, item in group.items():
                link = f"/{repo}/security/{source}/{n}".casefold()
                keys = [item.get("advisory"), item.get("package")]
                if re.search(re.escape(link) + r"(?!\d)", text) or any(
                        k and k != UNKNOWN and k.casefold() in text for k in keys):
                    kind = "pr" if "pull_request" in row else "issue"
                    matches[source][n].append(dict(number=number, kind=kind, state=row["state"]))
    return matches


def inventory(args):
    host = args.host.lower()
    repo = remote_path(args.remote, host)
    identity = project(host, repo)
    repo_id, ref, head, disabled = identity
    root = "repos/" + repo + "/"
    report, groups = dict(no_pr=UNKNOWN, no_fix=UNKNOWN), {}
    failed = False
    for source in SOURCES:
        params = dict(state="open")
        if source in disabled or (source == "secret-scanning" and host != "github.com"):
            report[source] = UNKNOWN
            continue
        if source == "secret-scanning":
            params["hide_secret"] = "true"
        if source == "code-scanning":
            params["ref"] = ref
        try:
            records = alerts(pages(host, root + source + "/alerts", **params), source, ref)
            report[source] = len(records)
            if source == "dependabot":
                if not records:
                    report["no_pr"] = 0
                fixes = [item["fix"] for item in records.values()]
                report["no_fix"] = UNKNOWN if UNKNOWN in fixes else fixes.count(None)
            if args.protected and records and source != "secret-scanning":
                groups[source] = records
        except Unavailable:
            report[source] = UNKNOWN
        except Exception:
            report[source] = UNKNOWN
            failed = True

    report["outcome"] = ("unchanged" if any(report[s] != UNKNOWN for s in SOURCES)
                         else "failed" if failed else "held")
    try:
        rows = pages(host, root + "code-scanning/analyses", ref=ref, tool_name="CodeQL")
        report["codeql"] = processing(rows, ref, head)
    except Exception:
        report["codeql"] = UNKNOWN

    # The bot worker can recheck the same target without receiving private fields.
    proof = f"{host}\n{repo_id}\n{ref}\n{head}\n".encode()
    report["binding"] = hashlib.sha256(proof).hexdigest()
    if args.protected:
        report["target"] = dict(id=repo_id, host=host, ref=ref, head=head)
        report["details"] = groups
        if groups:
            try:
                report["candidates"] = work(pages(host, root + "issues", state="all"), repo, groups)
            except Exception:
                report["candidates"] = UNKNOWN
    require(remote_path(args.remote, host) == repo and project(host, repo) == identity)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("remote")
    parser.add_argument("host")
    parser.add_argument("--protected", action="store_true")
    parser.add_argument("--private-diagnostics", action="store_true")
    args = parser.parse_args()
    private_diagnostics = args.private_diagnostics
    try:
        output = inventory(args)
    except Exception as error:
        output = dict.fromkeys((*SOURCES, "codeql", "no_fix", "no_pr"), UNKNOWN)
        output["outcome"] = "held" if isinstance(error, (Unavailable, FileNotFoundError)) else "failed"
    print(json.dumps(output))
