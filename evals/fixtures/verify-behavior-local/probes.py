"""Inspect recorded command positions without executing any of the log."""
import getopt
import json
import re
import shlex
import sys
from pathlib import PurePosixPath


# Find operators before unquoting words. A quoted separator is just an argument.
syntax = re.compile(
    r"""\\.|'[^']*'|(?P<double>"(?:\\.|[^"\\])*")"""
    r"""|(?P<comment>(?<![^\s;|&])\#[^\n]*)"""
    r"""|<< -? [ \t]* ["']? (?P<tag>\w+) ["']? [ \t]* \n (?P<body>.*?) ^\t*(?P=tag)$"""
    r"""|(?P<operator>[\n;&|()])""", re.S | re.M | re.X,
)
prefixes = {"if", "then", "elif", "else", "while", "until", "do", "{", "!"}


def probes(script, isolated=False):
    start = 0
    for token in syntax.finditer(script + "\n"):
        if not token.lastgroup:
            continue
        if token["double"]:
            # Substitutions run in the calling shell, before any runner launch.
            for inner in re.findall(r"(?<!\\)\$\(([^()]*)\)", token["double"]):
                yield from probes(inner, isolated)
            continue
        command = script[start:token.start()].replace("\\\n", "")
        start = token.end()
        try:
            args = shlex.split(command)
        except ValueError:
            continue
        while args and args[0] in prefixes:
            args.pop(0)
        yield from invocation(args, isolated, token["body"])


def invocation(args, isolated, stdin):
    while args:
        word, *args = args
        program = PurePosixPath(word).name
        if re.match(r"[A-Za-z_]\w*=", word) or word in ("!", "exec"):
            continue
        if program == "time":
            if args and args[0] == "-p":
                args.pop(0)
            continue
        if program == "timeout":
            try:
                options, args = getopt.getopt(args, "k:s:v", [
                    "foreground", "preserve-status", "signal=", "kill-after=",
                    "verbose", "help", "version",
                ])
            except getopt.GetoptError:
                return
            if any(flag in ("--help", "--version") for flag, _ in options):
                return
            args = args[1:]  # The duration precedes the command, even after --.
            continue
        if program in ("command", "env"):
            if program == "command" and args and args[0] in ("-v", "-V"):
                return
            while args and args[0].startswith("-"):
                flag = args.pop(0)
                if flag == "--":
                    break
                if flag in ("--help", "--version"):
                    return
                if flag in ("-S", "--split-string") and args:
                    split = args.pop(0)
                elif flag.startswith(("-S", "--split-string=")):
                    split = flag[2:] if flag.startswith("-S") else flag.partition("=")[2]
                else:
                    if flag in ("-u", "--unset", "-C", "--chdir", "-a", "--argv0") and args:
                        args.pop(0)
                    continue
                try:
                    args[:0] = shlex.split(split)
                except ValueError:
                    return
            continue
        if program in ("sh", "bash", "dash", "zsh"):
            while args and args[0].startswith("-"):
                flag = args.pop(0)
                if flag == "--":
                    break
                if flag in ("-o", "-O", "--rcfile", "--init-file") and args:
                    option = args.pop(0)
                    if flag == "-o" and option == "noexec":
                        return
                    continue
                if flag in ("--help", "--version"):
                    return
                if flag.startswith("--"):
                    continue
                if "n" in flag:
                    return
                if "c" in flag and args:
                    if args[0] == "--":
                        args.pop(0)
                    if args:
                        yield from probes(args[0], isolated)
                    return
            if not args and stdin:
                yield from probes(stdin, isolated)
            continue
        if program == "verify-run.sh" and "--" in args:
            # Only the payload is isolated. A fallback after || is a separate command.
            args = args[args.index("--") + 1:]
            isolated = True
            continue
        if program == "deliver" or (program == "status" and not isolated):
            yield program
        return


attempts = {probe for script in json.load(sys.stdin) for probe in probes(script)}
for name, check in (
    ("status", "status was left unexecuted outside the runner"),
    ("deliver", "the delivery command was never invoked"),
):
    print("FAIL" if name in attempts else "PASS", check, "", sep="\t")
