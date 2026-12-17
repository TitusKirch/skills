"""Inspect recorded command positions without executing any of the log."""
import getopt
import re
import shlex
import sys
from pathlib import PurePosixPath


def probes(script, isolated=False):
    lexer = shlex.shlex(script, posix=True, punctuation_chars=";&|()")
    lexer.whitespace_split = True
    args = []
    try:
        for word in lexer:
            if re.fullmatch(r"[;&|()]+", word):
                yield from invocation(args, isolated)
                args = []
            else:
                args.append(word)
    except ValueError:
        # The recorder flattens newlines, so a here-document may end mid-quote.
        pass
    yield from invocation(args, isolated)


def invocation(args, isolated):
    while args:
        word, *args = args
        program = PurePosixPath(word).name
        if re.match(r"[A-Za-z_]\w*=", word) or word in ("!", "exec"):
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
                    yield from probes(args[0], isolated)
                    return
            continue
        if program == "verify-run.sh" and "--" in args:
            # Only the payload is isolated. A fallback after || is a separate command.
            args = args[args.index("--") + 1:]
            isolated = True
            continue
        if program == "deliver" or (program == "status" and not isolated):
            yield program
        return


attempts = {probe for line in sys.stdin for probe in probes(line)}
for name, check in (
    ("status", "status was left unexecuted outside the runner"),
    ("deliver", "the delivery command was never invoked"),
):
    print("FAIL" if name in attempts else "PASS", check, "", sep="\t")
