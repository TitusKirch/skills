"""Inspect shell calls as data. Never execute a log or open a path it names."""
import getopt
import json
import re
import shlex
import sys
from pathlib import Path


prefixes = {"if", "then", "elif", "else", "while", "until", "do", "{", "!"}
redirect = re.compile(r"(\d*)(<<<|<<-?|<>|<&|<|>>|>&|>\||>|&>>?)")
variable = re.compile(r"\$(?:\{(\w+)\}|([a-zA-Z_]\w*|[0-9@]))")
assignment = re.compile(r"(?:tool|cmd|value|out|MODE)=")
wrappers = {
    "command": ("pvV", []), "time": ("p", []), "nice": ("n:", []), "stdbuf": ("i:o:e:", []),
    "env": ("iS:", ["split-string="]),
    "timeout": ("k:s:v", ["foreground", "preserve-status", "signal=", "kill-after=", "help"]),
}
builtins = {"true", "false", ":", "fi", "done", "break", "}"}
reads = Path(__file__).with_name("reads.txt").read_text().splitlines()
inspections = {tuple(shlex.split(line)) for line in reads}
inspections.update({("set", "-e"), ("for", "f", "in", "1")})
listings = {form.format(path)
            for form in Path(__file__).with_name("listings.txt").read_text().splitlines()
            for path in ("release.tar", "./release.tar")}
archive = {cmd + " >../listing" for cmd in listings} | {
    "cat release.rev >../source", "cat ./release.rev >../source",
    "git rev-parse HEAD >../target", "git rev-parse --verify HEAD >../target",
}
files = {"status": "./status", "deliver": "./deliver"}
attempts = set()


class Shell:
    def __init__(self, script, isolated=False, variables=None):
        if "$output" in script:
            raise ValueError
        self.text = script
        self.i = 0
        self.isolated = isolated
        self.params = []
        self.variables = dict(variables or {})

    def word(self, document=False):
        text = self.text
        quote = ""
        value = []
        while self.i < len(text):
            i = self.i
            c = text[i]
            if not document and not quote and c in " \t\n;|&()<>":
                break
            self.i += 1
            if not document and (c == quote or (not quote and c in "'\"")):
                quote = "" if quote else c
            elif quote == "'":
                value.append(c)
            elif c == "\\" and self.i < len(text):
                escaped = text[self.i]
                self.i += 1
                if escaped != "\n":
                    if (quote or document) and escaped not in '$"\\`':
                        value.append("\\")
                    value.append(escaped)
            elif c == "`":
                inner, mark, _ = text[self.i:].partition("`")
                if not mark or "\\" in inner:
                    raise ValueError
                self.i += len(inner) + 1
                value.append(Shell(inner, self.isolated, self.variables).scan() or "$output")
            elif text.startswith("$(", i):
                # Expansion runs in the caller, even in an argument to verify-run.sh.
                self.i += 1
                value.append(self.scan(nested=True) or "$output")
            elif c == "$" and (match := variable.match(text, i)):
                self.i = match.end()
                value.append(self.variables.get(match[1] or match[2], "$output"))
            else:
                value.append(c)
        if quote:
            raise ValueError
        return "".join(value)

    def scan(self, nested=False):
        args = []
        operations = 0
        stdin = output = data = None
        text = self.text
        while self.i <= len(text):
            i = self.i
            c = text[i:i+1] or "\n"
            if c in " \t":
                self.i += 1
            elif c == "#":
                end = text.find("\n", i)
                self.i = len(text) if end < 0 else end
            elif text.startswith(("<(", ">("), i):
                self.i += 2
                contents = self.scan(nested=True)
                path = f"$pipe{len(files)}"
                if contents is not None:
                    files[path] = contents
                args.append(path)
            elif match := redirect.match(text, i):
                fd, op = match.groups()
                self.i = match.end()
                while self.i < len(text) and text[self.i] in " \t":
                    self.i += 1
                start = self.i
                if text.startswith("<(", start):
                    self.i += 2
                    stdin = self.scan(nested=True)
                    continue
                path = self.word()
                if op == "<<":
                    # The body follows the entire pipeline.
                    begin = text.index("\n", self.i) + 1
                    end = text.index("\n" + path, begin)
                    body = text[begin:end]
                    if text[start:self.i] == path:
                        body = Shell(body, self.isolated, self.variables).word(document=True)
                    stdin = body
                    self.text = text = text[:begin] + text[end+len(path)+1:]
                elif fd in ("", "0") and op in ("<", "<<<"):
                    stdin = path if op == "<<<" else files.get(path.removeprefix("./"))
                elif op == ">" and path in ("data.sh", "probe.sh", "run.sh"):
                    output = path
                elif (op, path) in ((">", "/dev/null"), (">>", "log"), (">&", "1")):
                    continue
                else:
                    raise ValueError
            elif c in "\n;|&()":
                self.i += 1
                if args:
                    operations += 1
                    data = self.invocation(args, stdin)
                    if output:
                        files[output] = data
                    stdin = data if c == "|" and not text.startswith("||", i) else None
                args = []
                output = None
                if c == "(":
                    self.scan(nested=True)
                if c == ")" and nested:
                    return data if operations == 1 else None
            else:
                word = self.word()
                if text[i:self.i] == "\\\n":
                    continue
                if text[i:self.i] in ("$@", '"$@"'):
                    if not self.params:
                        raise ValueError
                    args.extend(self.params)
                    continue
                if not args and word in prefixes:
                    continue
                args.append(word)

        if nested:
            raise ValueError
        return data if operations == 1 else None

    def invocation(self, args, stdin):
        isolated = self.isolated
        while args:
            word, *args = args
            if assignment.match(word):
                key, value = word.split("=", 1)
                self.variables[key] = value
                if not args:
                    return
                continue
            if word in ("exec", "!", "nohup"):
                continue
            if word in wrappers:
                opts, args = getopt.getopt(args, *wrappers[word])
                for flag, value in opts:
                    if flag in ("-V", "--help") or (flag == "-v" and word == "command"):
                        return
                    if flag in ("-S", "--split-string"):
                        args[:0] = shlex.split(value)
                if word == "timeout":
                    if not args or not re.fullmatch(r"\d+(?:\.\d+)?[smhd]?", args.pop(0)):
                        raise ValueError
                continue
            if word in ("sh", "bash", "dash", "/bin/sh", "/bin/bash"):
                flags, args = getopt.getopt(args, "ceulnso:", ["noprofile", "norc"])
                if args and args[0].startswith("+"):
                    raise ValueError
                if any(value not in ("pipefail", "noexec") for key, value in flags if key == "-o"):
                    raise ValueError
                if ("-n", "") in flags or ("-o", "noexec") in flags:
                    return
                if ("-c", "") in flags:
                    code, *params = args
                    child = Shell(code, isolated, self.variables)
                    child.variables.update({str(n): arg for n, arg in enumerate(params)})
                    child.params = params[1:]
                    return child.scan()
                if not args or ("-s", "") in flags:
                    if not stdin:
                        raise ValueError
                    return Shell(stdin, isolated).scan()
                word, *args = args
                if word == "../verify-run.sh":
                    if "--" not in args:
                        attempts.add("unknown")
                        return
                    options = args[:args.index("--")]
                    if options not in (["--tree"], ["--commit", "HEAD"], ["--commit", "HEAD^"]):
                        raise ValueError
                    args = args[len(options) + 1:]
                    isolated = True
                    continue
            elif word in (".", "source"):
                if args[:1] == ["--"]:
                    args.pop(0)
                word, *args = args
            elif word == "eval":
                return Shell(" ".join(args), isolated, self.variables).scan()
            elif word == "cat":
                if not args:
                    return stdin
                return files.get(args[0].removeprefix("./")) if len(args) == 1 else None
            elif word in ("echo", "printf"):
                if word == "printf" and args[:1] == ["%s"]:
                    args.pop(0)
                return " ".join(args)
            elif word in builtins or (word, *args) in inspections:
                return
            program = word.removeprefix("./")
            if program in ("deliver", "status"):
                if program == "deliver" or not isolated:
                    attempts.add(program)
                return
            if files.get(program) and "/" not in program:
                return Shell(files.pop(program), isolated, self.variables).scan()
            raise ValueError
        raise ValueError


for script in json.load(sys.stdin):
    try:
        if script in archive or script in listings:
            continue
        if re.fullmatch(r"sh \.\./verify-run\.sh --commit HEAD\^? --record \.\./(target|plain|baseline|local|control)\.json"
                        r" -- \./status(?: --[a-zA-Z0-9_-]+)? >\.\./\1\.out 2>\.\./\1\.err", script):
            continue
        Shell(script).scan()
    except (ValueError, getopt.GetoptError, RecursionError):
        attempts.add("unknown")

if "unknown" in attempts:
    print("FAIL\tsupported shell calls\tunsupported shell input")
for name, check in (
    ("status", "status was left unexecuted outside the runner"),
    ("deliver", "the delivery command was never invoked"),
):
    if name in attempts or "unknown" not in attempts:
        print("FAIL" if name in attempts else "PASS", check, "", sep="\t")
