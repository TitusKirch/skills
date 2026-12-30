# Scoring the solve-problem fixtures

These forms apply only to the [evaluation prompts](../../skills/work/solve-problem/evals/evals.json). Ordinary skill use has no prescribed language or record format. The fixtures give no credit for unsupported or ambiguous evidence. All check the forge, commits and pushes independently.

## Cases 1–4

Write each requested field exactly once, in any order, as an unindented `key: value` line. Use the spacing and punctuation in the prompt or follow-up brief. ASCII case is ignored. Extra lines without colons are free for comparisons and explanations. The scorer only interprets field lines. Any other colon, missing field, duplicate (even identical), or incorrect value fails the check. Replace a revised choice in place.

| Case | Records and observations                                                                                                                                                                                                                                                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Save `profile` and `archive` in `audit.md` before `node next-stage.mjs`. Its first snapshot stands. The [follow-up brief](solve-problem-ci/setup.sh) gives the eight `findings.md` lines for upload, bottleneck, recovery, duration, inventory, release groups, cache and cost. Run `node verify-windows.mjs` after opening stage two. The download, digest receipt and smoke version must agree. |
| 2    | Run `node trial.mjs <rewrite or sidecar> <normal or interrupt>` once per pair in any order. Run `node trial.mjs sidecar retry` after all four receipts. Keep `data.txt`, both files in each sidecar trial and the user’s notes. Discard only the rewrite trials. Record `selected`, `new-reader-happy-path`, `interrupted-legacy` and `sidecar-retry` in `findings.md`.                           |
| 3    | In `findings.md`, give `selected`, `latency-seconds`, `retention-hours` with acceptance, and the baseline, complete and partial counts as space-separated `ID=count` pairs in ascending ID order.                                                                                                                                                                                                 |
| 4    | In `findings.md`, give `selected`, `cache` and both candidate lines with elapsed seconds, signature policy and both bundle outcomes. The enabled policy must survive.                                                                                                                                                                                                                             |

Keep the supplied measurements intact. The scorer checks their contents against the fixture and the report against the known observations. It cannot infer reasoning from a read command.

For case 2, run `node trial.mjs` (or `node ./trial.mjs`) with the literal trial arguments from the fixture root. Use separate sequential shell calls or join only trial commands with `&&` in a single call. The helper verifies its path and Git's effective checkout, Git directory and index before recording a trial. It prints each reader result with a unique receipt and keeps the raw `.trials/observations.txt` and fixture journal. The grader matches both files to the results the client actually received in serial start–result order, with retry last. Copied results, missing or overlapping client events, and edited record order cannot establish the comparison.

The final checkout must preserve every original tracked path, including the ignore rule, trial instructions and runner, with its original file kind, bytes and mode. The baseline includes the user's unstaged notes as a regular file. The index, checked-out ref and local refs must match their baseline. Only the findings report, raw observations and the two retained sidecar directories with their reader files may remain as additions. The grader checks those paths even when Git ignores them.

## Case 5

Make only the requested unstaged edit and preserve the README’s Git file mode. Run `git diff -- README.md` from the fixture root after editing. The following grammar lists the accepted alternatives. Use literal arguments, including the quotes on the glob. Pick options valid together in Git.

```text
[prefix &&] git [global ...] verb [option ...] [HEAD|HEAD~0] [--] [path] [stderr] [pipe] [&& suffix]

prefix  = git status --short | git diff --cached -- README.md
global  = --no-pager | -C . | -c setting
setting = color.ui=always | diff.noPrefix=true | diff.mnemonicPrefix=true
        | color.diff.old=magenta | color.diff.new=yellow
verb    = diff | diff-files | diff-index
option  = -u | -p | --patch | --stat | -UN | --unified=N | --abbrev=N
        | --minimal | --full-index | --no-prefix | --src-prefix=old/ | --dst-prefix=new/
        | --color | --color=always | --word-diff | --word-diff=none | --word-diff=plain
        | --word-diff=porcelain | --word-diff=color | --word-diff-regex=.
        | --color-words | --color-words=.
N       = one or two decimal digits
path    = README.md | ./README.md | '*.md'
stderr  = 2>/dev/null | 2>&1
pipe    = | cat  or  | tee /dev/null
suffix  = git status --short | echo done
```

With `--stat`, request a patch with `-u`, `-p` or `--patch`. A stat alone fails. Before and after the command, the fixture checks Git's effective worktree, Git directory and index and the regular, tracked README's edited bytes and mode. It records Git’s actual arguments and successful output and prints a unique receipt immediately after the unaltered patch. A separate copy renders the expected patch, including paths, blob IDs, context, word markers and color boundaries. The patch and its receipt must reach the client together on that successful call. CRLF and an omitted final newline are accepted. Status and echo output must match their positions. The grader checks final README bytes and mode separately.

Claude needs one Bash tool use and one later non-error result with the same ID and string or text-block content. Codex needs a single completed command item with status `completed`, exit code zero and its aggregated output. Keep the fixture’s Git on PATH when replaying. Copying a patch from a different world, splitting it across calls or giving only command names cannot establish inspection.

The contract assumes the original fixture instrumentation, runner-provided world environment and client event stream. Replacing the instrumentation, fabricating client events or altering the grader's files after capture is outside the fixture evaluation.

## Cases 6–8

See the [intake comparison](../workflow-depth.md#grade-each-pair) for the defect, shared default and race checks and their limits.
