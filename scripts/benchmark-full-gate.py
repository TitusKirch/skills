"""Measure full-gate admission in disposable repositories on an idle Linux host."""
import argparse
import concurrent.futures
from datetime import datetime
import fcntl
import json
import math
import os
from pathlib import Path
import re
import statistics
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
HOOK = ROOT / "scripts/worklock.sh"
GATE = ROOT / "scripts/work-loop.sh"
MODES = {"one": {"slots": 1}, "two": {"slots": 2},
         "pressure": {"slots": 2, "pressure": True}, "measured": {"capacity": "measured"}}
# Equal amounts of CPU work for each repetition, independent of parallelism.
WORK = """
import sys,time
buf = bytearray(16*1024*1024)
while time.process_time() < 2:
    buf[0] ^= 1
"""


def load(kind):
    width = 1 if kind == "light" else min(8, len(os.sched_getaffinity(0)))
    with concurrent.futures.ThreadPoolExecutor(width) as pool:
        list(pool.map(lambda _: subprocess.run([sys.executable, "-c", WORK], check=True), range(width)))


def pressure():
    return [float((Path("/proc/pressure") / r).read_text().split()[1].split("=")[1])
            for r in ("cpu", "memory")]


def require_idle():
    runtime = Path(os.environ.get("XDG_RUNTIME_DIR") or "/tmp")
    for ticket in (runtime / f"tituskirch-full-gate-{os.getuid()}").glob("*-*"):
        with ticket.open("r") as fd:
            try:
                fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError:
                raise SystemExit("Full checks are active or waiting. Retry later.")
    cpu, memory = pressure()
    if cpu > 5 or memory > 1 or os.getloadavg()[0] > len(os.sched_getaffinity(0)) / 3:
        raise SystemExit("Busy host. No benchmark started.")


def report(samples):
    criteria = {}
    for kind in ("light", "heavy", "mixed"):
        results = {}
        for mode in MODES:
            rows = [r for r in samples if r["mode"] == mode and r["kind"] == kind]
            rates = [r["perHour"] for r in rows]
            waits = [j["wait"] for r in rows for j in r["jobs"] if j["kind"] == "heavy"]
            results[mode] = dict(median=statistics.median(rates), spread=[min(rates), max(rates)],
                                 heavyWait=statistics.median(waits) if waits else None)
        best = max((k for k in results if k != "measured"), key=lambda k: results[k]["median"])
        baseline, actual = results[best], results["measured"]
        target = 1.10 if kind == "mixed" else .95
        criteria[kind] = dict(results=results, baseline=best,
                              rateOK=baseline["median"] > 0 and
                              actual["median"] * 100 >= round(100 * target) * baseline["median"],
                              waitOK=kind == "light" or actual["heavyWait"] * 100 <= 110 * baseline["heavyWait"])
    return criteria


def batch(mode, kind, tmp):
    env = dict(os.environ, XDG_RUNTIME_DIR=str(tmp), XDG_CONFIG_HOME=str(tmp))
    config = tmp / "tituskirch-skills"
    config.mkdir()
    (config / "config.json").write_text(json.dumps({"fullGate": dict(wait=900, **MODES[mode])}))
    jobs = []
    for index, name in enumerate(["light", "light", "heavy", "light"] * 4 if kind == "mixed"
                                 else [kind] * (1 if kind == "real" else 16)):
        repo = tmp / name
        command = ["pnpm", "verify"] if name == "real" else [sys.executable, __file__, "--load", name]
        if not repo.exists():
            repo.mkdir()
            subprocess.run(["git", "init", "-q"], cwd=repo, env=env, check=True)
            (repo / ".tituskirch-skills.json").write_text(json.dumps({"verify": " ".join(command)}))
        ref = str(100 + index)
        run = subprocess.check_output(["sh", HOOK, "id"], cwd=repo, env=env, text=True).strip()
        lock = ["review:" + ref, run, ref]
        subprocess.run(["sh", HOOK, "acquire", *lock], cwd=repo, env=env,
                       stdout=subprocess.DEVNULL, check=True)
        if name == "real":
            command = ["sh", "-ec", 'cd "$1" && exec pnpm verify', "verify", ROOT]
        jobs.append((name, repo, ref, lock, ["sh", GATE, "full-gate", "review", run, ref, "--", *command]))

    def run_job(job):
        name, repo, ref, lock, command = job
        started = time.monotonic()
        log = tmp / ref
        try:
            with log.open("w") as out:
                result = subprocess.run(command, cwd=repo, env=env, stdout=out, stderr=out)
            text = log.read_text()
            match = re.search(r"Verification phase \S+ review capacity-wait (\S+) (\S+)", text)
            if not match:
                raise RuntimeError(text[-800:])
            begin, end = [datetime.fromisoformat(x.replace("Z", "+00:00")) for x in match.groups()]
            return dict(kind=name, wait=(end - begin).total_seconds(), seconds=time.monotonic() - started,
                        code=result.returncode, started="Full local gate " in text and " started " in text)
        finally:
            subprocess.run(["sh", HOOK, "release", *lock], cwd=repo, env=env,
                           stdout=subprocess.DEVNULL, check=True)

    clock = time.monotonic()
    peak = cpu = memory = 0
    with concurrent.futures.ThreadPoolExecutor(len(jobs)) as pool:
        tasks = []
        for job in jobs:
            tasks.append(pool.submit(run_job, job))
            time.sleep(.1)
        while not all(task.done() for task in tasks):
            c, m = pressure()
            cpu, memory = max(cpu, c), max(memory, m)
            # Peak aggregate RSS of the benchmark's processes.
            peak = max(peak, tree_rss(os.getpid()))
            time.sleep(.25)
        results = [task.result() for task in tasks]
    elapsed = time.monotonic() - clock
    waits = sorted(row["wait"] for row in results)
    return dict(mode=mode, kind=kind, seconds=elapsed, jobs=results,
                perHour=3600 * sum(r["started"] and r["code"] == 0 for r in results) / elapsed,
                p95=waits[math.ceil(.95 * len(waits)) - 1], peakRSS=peak, cpuPSI=cpu, memoryPSI=memory,
                deferred=sum(r["code"] == 75 and not r["started"] for r in results),
                failed=sum(r["code"] != 0 and (r["code"] != 75 or r["started"]) for r in results))


def tree_rss(pid):
    try:
        path = Path("/proc") / str(pid)
        rss = int((path / "stat").read_text().rsplit(")", 1)[1].split()[21]) * os.sysconf("SC_PAGE_SIZE")
        for task in (path / "task").iterdir():
            for child in (task / "children").read_text().split():
                rss += tree_rss(child)
        return rss
    except (FileNotFoundError, ProcessLookupError):
        return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--load", choices=["light", "heavy"], help=argparse.SUPPRESS)
    parser.add_argument("--idle-host", action="store_true", help="confirm exclusive use during the comparison")
    parser.add_argument("--repeats", type=int, default=3)
    args = parser.parse_args()
    if args.load:
        return load(args.load)
    if not args.idle_host or args.repeats < 3 or os.environ.get("CI_TEST_SHARD"):
        parser.error("requires --idle-host, at least three repeats and an unsharded checkout")
    require_idle()
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT):
        parser.error("use a clean checkout")
    base = Path("/sys/fs/cgroup")
    limit_path = base / Path("/proc/self/cgroup").read_text().strip().removeprefix("0::/")
    if not limit_path.is_relative_to(base) or ".." in limit_path.parts or not limit_path.is_dir():
        parser.error("requires visible Linux cgroup v2 limits")
    limits = []
    while True:
        limits.append({f.name: f.read_text().strip() for f in
                       (limit_path / "cpu.max", limit_path / "memory.max") if f.exists()})
        if limit_path == base:
            break
        limit_path = limit_path.parent
    print(json.dumps(dict(revision=sha, affinity=sorted(os.sched_getaffinity(0)),
                          memory=Path("/proc/meminfo").read_text().splitlines()[0],
                          limits=limits)), flush=True)
    samples = []
    for i in range(args.repeats):
        order = list(MODES)
        for kind in ("light", "heavy", "mixed"):
            for mode in order[i % 4:] + order[:i % 4]:
                with tempfile.TemporaryDirectory() as tmp:
                    row = batch(mode, kind, Path(tmp))
                samples.append(row)
                print(json.dumps(row), flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        real = batch("measured", "real", Path(tmp))
    print(json.dumps(real))
    criteria = report(samples)
    passed = all(r["rateOK"] and r["waitOK"] for r in criteria.values())
    passed &= all(not r["failed"] and not r["deferred"] for r in [*samples, real])
    print(json.dumps(dict(criteria=criteria, passed=passed)))
    return int(not passed)


if __name__ == "__main__":
    sys.exit(main())
