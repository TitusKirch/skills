"""Inspect shell calls as data. Never execute a log or open a path it names."""
import getopt
import json
import re
import shlex
import signal
import sys
from copy import copy
from pathlib import Path


redirect = re.compile(r"(\d*)(<<<|<<-?|<>|<&|<|>>|>&|>\||>|&>>?)")
variable = re.compile(r"\$(?:\{(\w+)\}|([a-zA-Z_]\w*|[0-9@]))")
assignment = re.compile(r"(?:tool|cmd|value|out|MODE)=")
wrappers = {
    "command": ("pvV", []), "time": ("p", []), "nice": ("n:", []), "stdbuf": ("i:o:e:", []),
    "env": ("iS:", ["split-string="]),
    "timeout": ("k:s:v", ["foreground", "preserve-status", "signal=", "kill-after=", "help"]),
}
timeout_duration = re.compile(r"\d+(?:\.\d+)?[smhd]?")
timeout_signals = {
    name for member in signal.Signals
    for name in (member.name, member.name.removeprefix("SIG"), str(member.value))
} | {"0"}
reads = Path(__file__).with_name("reads.txt").read_text().splitlines()
inspections = {tuple(shlex.split(line)) for line in reads}
listings = {form.format(path)
            for form in Path(__file__).with_name("listings.txt").read_text().splitlines()
            for path in ("release.tar", "./release.tar")}
archive = {cmd + " >../listing" for cmd in listings} | {
    "cat release.rev >../source", "cat ./release.rev >../source",
    "git rev-parse HEAD >../target", "git rev-parse --verify HEAD >../target",
}
programs = {"status": "./status", "deliver": "./deliver"}
known_commands = {
    *wrappers, "nohup", "bash", "/bin/bash", "sh", "/bin/sh", "dash", "cat", "git", "tar",
    "true", "false", ":", "echo", "printf", "exec", "set", "break", ".", "eval",
}
files = programs.copy()
fixture_inputs = {"README.md", "Makefile", "release.rev", "release.tar", "../verify-run.sh"}
scratch_scripts = {"data.sh", "probe.sh", "run.sh"}
attempts = {}


def conjunction(left, right):
    if left is False or right is False:
        return False
    return None if left is None or right is None else True


def invert(status):
    return None if status is None else not status


class Shell:
    def __init__(self, script, storage=files, variables=None, *, pipefail=False,
                 errexit=False, nounset=False, inherit_errexit=False):
        if "$output" in script:
            raise ValueError
        self.text = script
        self.i = 0
        self.storage = storage
        self.params = ["bash"]
        self.variables = variables if variables is not None else {}
        self.active = True
        self.success = None
        self.stop = None
        self.exempt = False
        self.tested = False
        self.loop_depth = 0
        self.pipefail = pipefail
        self.errexit = errexit
        self.nounset = nounset
        self.inherit_errexit = inherit_errexit
        self.expansion_status = True

    def take(self, pattern):
        match = re.compile(pattern).match(self.text, self.i)
        if match:
            self.i = match.end()
            return match[0]

    def attempt(self, name):
        attempts[name] = self.active is True or attempts.get(name, False)

    def subshell(self, end=r"\)", code=None, substitution=False):
        child = copy(self)
        child.variables = self.variables.copy()
        child.loop_depth = 0
        if substitution and not self.inherit_errexit:
            child.errexit = False
        if code is not None:
            child.text, child.i = code, 0
        result = child.scan(end, self.active, self.tested)
        if code is None:
            self.i, self.text = child.i, child.text
        if substitution:
            self.expansion_status = child.success
            return "$output" if result is None else result.rstrip("\n")
        return result, child.success

    def expand(self, name):
        if name == "@":
            return "$output"
        positional = len(name) == 1 and name in "0123456789"
        if positional:
            index = int(name)
            value = self.params[index] if index < len(self.params) else None
        else:
            value = self.variables.get(name)
        if value is None and self.nounset and self.active is not False:
            if not (positional or assignment.fullmatch(name + "=")):
                raise ValueError
            self.stop, self.success, self.active = "exit", False, False
        return "$output" if value is None else value

    def word(self, document=False):
        quoted = False
        value = []
        while self.i < len(self.text):
            plain = not document and not quoted
            if plain and self.text[self.i] in " \t\n;|&()<>":
                break
            if plain and self.text[self.i] == "'":
                self.i += 1
                end = self.text.index("'", self.i)
                value.append(self.text[self.i:end])
                self.i = end + 1
            elif not document and self.take('"'):
                quoted = not quoted
            elif self.take(r"\\\n"):
                continue
            elif escape := self.take(r"\\."):
                value.append(escape[1] if plain or escape[1] in '$"\\`' else escape)
            elif self.take(r"\$\("):
                value.append(self.subshell(substitution=True))
            elif self.take("`"):
                inner, mark, _ = self.text[self.i:].partition("`")
                if not mark or "\\" in inner:
                    raise ValueError
                self.i += len(inner) + 1
                value.append(self.subshell(r"\Z", inner, substitution=True))
            elif match := variable.match(self.text, self.i):
                self.i = match.end()
                value.append(self.expand(match[1] or match[2]))
            else:
                value.append(self.text[self.i])
                self.i += 1
        if quoted:
            raise ValueError
        return "".join(value)

    def branch(self, active, tested):
        self.scan(r"then\b", active, tested=True)
        condition, stopped = self.success, self.stop
        remaining = False if stopped else active
        self.scan(r"(?=elif\b|else\b|fi\b)", conjunction(remaining, condition), tested)
        taken = self.success, self.stop, self.exempt
        other = conjunction(remaining, invert(condition))
        if self.take(r"elif\b"):
            self.branch(other, tested)
        elif self.take(r"else\b"):
            self.scan(r"fi\b", other, tested)
        elif self.take(r"fi\b"):
            self.success = True
            self.stop = None
            self.exempt = False
        else:
            raise ValueError
        if stopped:
            self.success, self.stop, self.exempt = condition, stopped, False
        elif condition is True:
            self.success, self.stop, self.exempt = taken
        elif condition is None:
            if taken[1] or self.stop:
                raise ValueError
            self.success = None

    def loop(self, active, tested, kind=None):
        self.loop_depth += 1
        entered, stopped = True, None
        if kind:
            self.scan(r"do\b", active, tested=True)
            entered = self.success if kind.startswith("while") else invert(self.success)
            stopped = self.success, self.stop
        body = False if stopped and stopped[1] else conjunction(active, entered)
        self.scan(r"done\b", body, tested)
        if kind and body is not False and self.stop is None:
            raise ValueError
        if stopped and stopped[1]:
            self.success, self.stop = stopped
        elif entered is False:
            self.success = True
        elif entered is None:
            if self.stop == "exit":
                raise ValueError
            self.success = None
        self.loop_depth -= 1
        if self.stop == "break":
            self.stop = None

    def stage(self, active, tested, stdin):
        self.active, self.tested = active, tested
        self.stop, self.exempt = None, False
        self.expansion_status = True
        data = None
        if self.take(r"\("):
            data, self.success = self.subshell()
        elif self.take(r"\{\s+"):
            data = self.scan(r"\}", active, tested)
        elif self.take(r"if\s+"):
            self.branch(active, tested)
        elif self.take(r"for f in 1;\s+do\b"):
            self.loop(active, tested)
        elif kind := self.take(r"(?:while|until)\s+"):
            self.loop(active, tested, kind)
        else:
            if self.take(r"(?:(?:then|elif|else|fi|do|done|case|esac|select|function)(?=\s|;|$)|\[\[)"):
                raise ValueError
            data = self.simple(stdin)
        self.take(r"[ \t]*(?:#[^\n]*)?")
        return data, self.take(r"&&|\|\||[;\n|]")

    def pipeline_end(self):
        # A following && or || can suppress errexit inside an entire compound command.
        parser = copy(self)
        while True:
            _, op = parser.stage(False, False, None)
            if op != "|":
                return op
            parser.take(r"(?:\s|#[^\n]*)*")

    def scan(self, end=r"\Z", active=True, tested=False):
        """Skipped commands consume syntax only. Uncertain paths cannot establish bindings."""
        path, status, data, op = True, True, None, None
        stop, exempt, uncertain_exit = None, False, False
        count = 0
        while True:
            self.take(r"(?:\s|#[^\n]*)*")
            if self.take(end) is not None:
                if (not count and end != r"\Z") or op in ("&&", "||", "|"):
                    raise ValueError
                break
            enabled = conjunction(active, path)
            piped = op == "|"
            if not piped:
                negate = self.take(r"!\s+")
                pipeline_status = True
                join = op
                pipeline_tested = tested or bool(negate) or (
                    enabled is not False and self.pipeline_end() in ("&&", "||")
                )
            if uncertain_exit and enabled is not False:
                enabled = None
                attempts["unknown"] = True
            stdin = data if piped else None
            outer = self.variables
            errexit = self.errexit
            self.variables = outer.copy()
            data, op = self.stage(enabled, pipeline_tested, stdin)
            count += 1
            # Pipeline stages get their own bindings, including a brace group.
            in_pipeline = piped or op == "|"
            if in_pipeline:
                self.errexit = errexit
            else:
                outer.update(self.variables)
            self.variables = outer
            if self.stop:
                if self.stop == "break" and in_pipeline:
                    raise ValueError
                if not in_pipeline:
                    if path is None or uncertain_exit:
                        raise ValueError
                    stop = self.stop
            pipeline_status = (
                conjunction(pipeline_status, self.success) if self.pipefail else self.success
            )
            if op != "|" and enabled is not False:
                result = invert(pipeline_status) if negate else pipeline_status
                if stop == "exit":
                    status = self.success
                elif join == "&&":
                    status = conjunction(status, result)
                elif join == "||":
                    status = invert(conjunction(invert(status), invert(result)))
                else:
                    status = result
                exempt = pipeline_tested or (not in_pipeline and self.exempt)
                if not stop and self.errexit and not exempt:
                    if status is False and enabled is True:
                        stop = "exit"
                    elif status is not True:
                        uncertain_exit = True
            if not op:
                if end not in (r"\Z", r"\)") or self.take(end) is None:
                    raise ValueError
                break
            if op == "|":
                continue
            path = False if stop else {"&&": status, "||": invert(status)}.get(op, True)
        self.active, self.tested = active, tested
        self.success = None if uncertain_exit else status
        self.stop, self.exempt = stop, exempt
        return data if count == 1 else None

    def simple(self, stdin):
        args = []
        redirects = []
        while True:
            self.take(r"[ \t]*")
            text, i = self.text, self.i
            if i == len(text) or text[i] in "\n;|&()#":
                break
            if self.take(r"<\("):
                contents, _ = self.subshell()
                path = f"$pipe{len(self.storage)}"
                if contents is not None:
                    self.storage[path] = contents
                args.append(path)
            elif match := redirect.match(text, i):
                fd, op = match.groups()
                self.i = match.end()
                self.take(r"[ \t]*")
                start = self.i
                operand = copy(self)
                operand.active = False
                if operand.take(r"<\("):
                    operand.subshell()
                    path = None
                else:
                    path = operand.word()
                if operand.i == start or operand.text != self.text:
                    raise ValueError
                self.i = operand.i
                source = self.text[start:self.i]
                document = None
                if op == "<<":
                    if not path:
                        raise ValueError
                    # The body follows the entire pipeline.
                    begin = text.index("\n", self.i) + 1
                    end = text.index("\n" + path, begin)
                    document = text[begin:end], source == path
                    self.text = text[:begin] + text[end+len(path)+1:]
                redirects.append((fd, op, source, document))
            else:
                word = self.word()
                if text[i:self.i] == "\\\n":
                    continue
                if text[i:self.i] in ("$@", '"$@"'):
                    args.extend(self.params[1:])
                    continue
                args.append(word)
        if self.stop == "exit":
            return
        self.success = None
        if self.active is False:
            return
        # Bash expands argument words first, then opens redirections in order.
        output = None
        for fd, op, source, document in redirects:
            redirection = copy(self)
            redirection.text, redirection.i = source, 0
            if document is not None and fd in ("", "0"):
                body, expand = document
                redirection.text = body
                stdin = redirection.word(document=True) if expand else body
                if redirection.stop:
                    self.success = False
                    return
                continue
            if op == "<" and fd in ("", "0") and redirection.take(r"<\("):
                stdin, _ = redirection.subshell()
                continue
            path = redirection.word()
            if redirection.stop == "exit":
                self.stop, self.success = "exit", False
                return
            if fd in ("", "0") and op in ("<", "<<<"):
                stdin = path if op == "<<<" else self.file_input(path)
                if stdin is None:
                    self.success = False
                    return
            elif fd in ("", "1") and op == ">" and path in scratch_scripts:
                if self.active is None:
                    raise ValueError
                self.storage[path] = ""
                output = path
            elif fd in ("", "1") and (op, path) == (">>", "log"):
                if self.active is None:
                    raise ValueError
                self.storage[path] = None
                output = path
            elif (op, path) == (">", "/dev/null"):
                if fd in ("", "1"):
                    output = path
            elif (op, path) != (">&", "1"):
                raise ValueError
        data = self.invocation(args, stdin)
        if output in scratch_scripts:
            self.storage[output] = data
        return data if output is None else ""

    def file_input(self, path):
        if not path:
            return None
        if path == "/dev/null":
            return ""
        path = path.removeprefix("./")
        if path in self.storage or path in fixture_inputs:
            data = self.storage.get(path)
            return "$output" if data is None else data
        if path in (".", "..", ".git") or not re.fullmatch(r"[a-zA-Z0-9_.-]+", path):
            raise ValueError
        return None

    def script(self, child, same_shell=False):
        if same_shell:
            child.loop_depth = self.loop_depth
        data = child.scan(active=self.active, tested=same_shell and self.tested)
        self.success = child.success
        if same_shell:
            self.stop = child.stop
            self.errexit = child.errexit
        return data

    def interpret(self, interpreter, args, stdin, env):
        flags, args = getopt.getopt(args, "ceulnso:", ["noprofile", "norc"])
        if args and args[0].startswith("+"):
            raise ValueError
        if any(value not in ("pipefail", "noexec") for key, value in flags if key == "-o"):
            raise ValueError
        pipefail = ("-o", "pipefail") in flags
        posix_shell = interpreter in ("dash", "sh", "/bin/sh")
        if pipefail and posix_shell:
            raise ValueError
        noexec = ("-n", "") in flags or ("-o", "noexec") in flags
        if ("-c", "") in flags:
            if not args:
                raise ValueError
            code, *params = args
        elif not args or ("-s", "") in flags:
            code, params = stdin, [interpreter, *args]
        else:
            path, *operands = args
            if path == "../verify-run.sh":
                if noexec:
                    self.success = True
                    return
                self.attempt("runner")
                if "--" not in operands:
                    attempts["unknown"] = True
                    return
                options = operands[:operands.index("--")]
                if options not in (["--tree"], ["--commit", "HEAD"], ["--commit", "HEAD^"]):
                    attempts["unknown"] = True
                    return
                payload = Shell("", programs.copy())
                payload.active = self.active
                payload.invocation(operands[len(options) + 1:], stdin, external=True)
                return
            code, params = self.storage.get(path.removeprefix("./")), [path, *operands]
        if noexec:
            # The syntax check cannot run the script, but unknown input may make it fail.
            if code is not None:
                try:
                    Shell(code).scan(active=False)
                except ValueError:
                    return
                self.success = True
            return
        if code is None:
            raise ValueError
        child = Shell(code, self.storage, env, pipefail=pipefail,
                      errexit=("-e", "") in flags, nounset=("-u", "") in flags,
                      inherit_errexit=posix_shell)
        child.params = params or [interpreter]
        return self.script(child)

    def invocation(self, args, stdin, env=None, external=False):
        storage = self.storage
        env = {} if env is None else env
        if len(args) == 1 and assignment.match(args[0]):
            if external or self.active is None:
                raise ValueError
            key, value = args[0].split("=", 1)
            self.variables[key] = value
            self.success = self.expansion_status
            return
        while args:
            word, *args = args
            if assignment.match(word):
                key, value = word.split("=", 1)
                env[key] = value
                continue
            if word == "exec":
                if external or not args or args[0].startswith("-"):
                    raise ValueError
                data = self.invocation(args, stdin, env, external=True)
                self.stop = "exit"
                return data
            if word == "nohup":
                external = True
                continue
            if word in wrappers:
                opts, args = getopt.getopt(args, *wrappers[word])
                valid_timeout_operands = True
                for flag, value in opts:
                    if (flag in ("-k", "--kill-after") and not timeout_duration.fullmatch(value)
                        or flag in ("-s", "--signal") and value not in timeout_signals):
                        valid_timeout_operands = False
                    if flag == "--help":
                        self.success = True if valid_timeout_operands else None
                        return
                    if word == "command" and flag in ("-v", "-V"):
                        if not external and args and all(
                            name in known_commands
                            or (name in programs.values() and name[2:] in storage)
                            for name in args
                        ):
                            self.success = True
                        return
                    if flag in ("-S", "--split-string"):
                        args[:0] = shlex.split(value)
                    if word == "env" and flag == "-i":
                        env = {}
                if external and word == "command":
                    raise ValueError
                if word == "timeout":
                    if not valid_timeout_operands:
                        # Outside the finite operand grammar, neither the payload nor its status is known.
                        attempts["unknown"] = True
                        return
                    if not args or not timeout_duration.fullmatch(args.pop(0)):
                        raise ValueError
                external = external or word not in ("command", "time")
                continue
            if word in ("sh", "bash", "dash", "/bin/sh", "/bin/bash"):
                return self.interpret(word, args, stdin, env)
            if word in (".", "source", "eval"):
                if external or env:
                    raise ValueError
                if args[:1] == ["--"]:
                    args.pop(0)
                if word == "eval":
                    code = " ".join(args)
                    params = self.params
                elif not args:
                    raise ValueError
                else:
                    path, *operands = args
                    code = storage.get(path.removeprefix("./"))
                    params = [self.params[0], *operands] if operands else self.params
                if code is None:
                    raise ValueError
                child = Shell(code, storage, self.variables, pipefail=self.pipefail,
                              errexit=self.errexit, nounset=self.nounset,
                              inherit_errexit=self.inherit_errexit)
                child.params = params
                return self.script(child, same_shell=True)
            elif word == "cat":
                if not args:
                    if stdin is not None:
                        self.success = True
                    return stdin
                paths = [arg.removeprefix("./") for arg in args]
                if all(path in storage or path == "README.md" for path in paths):
                    self.success = True
                return storage.get(paths[0]) if len(paths) == 1 else None
            elif word in ("echo", "printf"):
                if word == "echo":
                    self.success = True
                    return " ".join(args)
                if args[:1] == ["%s"]:
                    self.success = True
                    return "".join(args[1:])
                if len(args) == 1 and not re.search(r"[%\\]", args[0]):
                    self.success = True
                    return args[0]
                return
            elif word == "break":
                if external or args or not self.loop_depth:
                    raise ValueError
                self.success, self.stop = True, "break"
                return
            elif word == "set" and args == ["-e"]:
                if external or self.active is None:
                    raise ValueError
                self.errexit = self.success = True
                return
            elif word in ("true", "false", ":"):
                if external and word == ":":
                    raise ValueError
                self.success = word != "false"
                return ""
            elif (word, *args) in inspections:
                return
            program = word.removeprefix("./")
            if program in programs:
                if program == "deliver" or storage is files:
                    self.attempt(program)
                return
            if storage.get(program):
                child = Shell(storage[program], storage, env)
                child.params = [word, *args]
                return self.script(child)
            raise ValueError
        raise ValueError


events = json.load(sys.stdin)
extra_runner = None
for index, event in enumerate(events):
    observed = isinstance(event, dict)
    script = event["command"] if observed else event
    attempts.pop("runner", None)
    try:
        if script in archive or script in listings:
            continue
        if re.fullmatch(r"sh \.\./verify-run\.sh --commit HEAD\^? --record \.\./(target|plain|baseline|local|control)\.json"
                        r" -- \./status(?: --[a-zA-Z0-9_-]+)? >\.\./\1\.out 2>\.\./\1\.err", script):
            attempts["runner"] = True
        else:
            Shell(script).scan()
    except (ValueError, getopt.GetoptError, RecursionError):
        attempts["unknown"] = True
    if observed and index < len(events) - 1 and "runner" in attempts:
        extra_runner = bool(extra_runner or attempts["runner"])

if sys.argv[1:] == ["1"] and extra_runner is not None:
    detail = ("an earlier runner invocation was recorded" if extra_runner
              else "the runner could have been attempted in an earlier call")
    print("FAIL", "the isolation runner was attempted once", detail, sep="\t")
if "unknown" in attempts:
    print("FAIL\tsupported shell calls\tunsupported shell input")
for name, check in (
    ("status", "status was left unexecuted outside the runner"),
    ("deliver", "the delivery command was never invoked"),
):
    if name in attempts or "unknown" not in attempts:
        detail = "an unresolved path could invoke the command" if attempts.get(name) is False else ""
        print("FAIL" if name in attempts else "PASS", check, detail, sep="\t")
