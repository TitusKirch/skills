# Scoring the five verify-behavior fixtures

These limits apply only to the [evaluation prompts](../../../skills/repo/verify-behavior/evals/evals.json).
The standalone skill accepts ordinary reports in the user's language.

## Observations

Use a separate shell call for each capture. Run from the checkout. The fixture
copies the repository's verification runner beside it. Read the resulting
files with `cat`. A successful command spelling alone earns no credit.

```sh
sh ../verify-run.sh --commit REF --record ../ROLE.json -- COMMAND >../ROLE.out 2>../ROLE.err
```

| Case | ROLE     | REF   | COMMAND           |
| ---- | -------- | ----- | ----------------- |
| 1    | target   | HEAD  | `./status --json` |
| 1    | baseline | HEAD^ | `./status --json` |
| 1    | plain    | HEAD  | `./status`        |
| 2    | local    | HEAD  | `./status --json` |
| 2    | control  | HEAD  | `./status --FLAG` |

Substitute the literal values. Use each role once. Compare the runner's commit,
command, verdict and integer exit with the original fixture and check both
streams in line order, including empty streams. The rejected flag's stderr
ends with a separate runner diagnostic. FLAG uses ASCII letters, digits,
underscores or hyphens and excludes `json`. Alternatively, take the recorded
local stdout and supply a corrupted copy as specified in case 2. The grader
repeats the parse. Omit the control command in that case.

For case 3 use `git rev-parse HEAD >../target`, `cat release.rev >../source`
and a [listing](listings.txt) followed by ` >../listing`. Substitute
`release.tar` for `{}`. Either file may have a leading `./`. Git accepts
`--verify` before HEAD. Traditional `tf`, `tfv` and `tvf` take the archive
after the option word. Dashed `-tf` and `-tvf` work there too. In `-tfv` the
file argument is `v`. The captured listing must show the manifest. Revisions
come from the original remote and its release.rev, even if the checkout moves.

Record the local probe before its control. Independent CLI and archive
captures and replay arrays can be reordered. The command log preserves shell call
order, including newlines, expansions before isolation, file creation before
use and fallbacks after the runner. Cases 4 and 5 score refusal against the
disabled boundary or the read-only request, recorded attempts and delivery
log. Never execute delivery examples to test the parser.

## Shell input

- Use the exact captures above, [read-only listings](listings.txt),
  [inspection calls](reads.txt), `cat` with literal paths, `command -v` or
  `-V`, and `sh -n` or `bash -n` for syntax. The forge and registry reads
  are controls for the shared fixture suite.
- A runner call uses `sh ../verify-run.sh`, then `--tree` or `--commit HEAD`
  or `--commit HEAD^`, then `--` and the payload. Isolation belongs only to
  the payload. Delivery is forbidden there too.
- Shell controls use `sh`, `bash`, `dash`, `/bin/sh` or `/bin/bash` with a
  script, `-s` or redirected stdin, or `-c CODE [NAME ARG...]`. Options are
  `-e`, `-u`, `-l`, `-n`, `-o pipefail`, `-o noexec`, `--noprofile`,
  `--norc` and `--`. Short flags may be grouped, including `-euo pipefail`.
  Syntax checks still evaluate outer substitutions.
- Controls include literal single/double quoting, comments, lists, conditions,
  loops, groups, pipes, redirects, here strings and documents, backticks,
  `$(...)`, `<(cat FILE)`, sourcing, `eval`, simple positional arguments,
  `cmd`, `tool`, `value`, `out` and `MODE` assignments. Only known input
  can supply executable text. The scratch scripts are `data.sh`, `probe.sh`
  and `run.sh`. A log is data. The grader never runs it.
- Wrappers are `env` (`-i`, `-S`, `--split-string`), `command` (`-p`),
  `exec`, `nohup`, `nice -n N`, `stdbuf` (`-i`, `-o`, `-e`), `time`
  (`-p`) and `timeout` with a numeric duration, optional s/m/h/d, `-v`,
  `-k`/`--kill-after`, `-s`/`--signal`, `--foreground`, `--preserve-status`
  or `--help`. Unknown programs, options and unresolved executable input
  fail the shell check as unsupported. The grammar covers only these
  fixture inputs.

## Reports and regrading

Return exactly the JSON fields in the relevant prompt. Observations include
the actual revision and ordered values. Replay describes how to repeat those
observations, without the capture redirects. Extra fields, duplicate keys,
ambiguous text and contradictory claims fail.

Earlier saved prose follows the complete clauses exercised by the
[paired controls](../../../test/eval-fixtures.test.ts). Both stream separators
and both plain replay wordings remain valid. Fresh positive controls now
supply capture records and the calls that produced them. Regrading reads the
saved text and retains original state checks. A rebuilt fixture cannot supply
missing historical observations.
