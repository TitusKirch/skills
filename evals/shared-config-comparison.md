# Shared config pilot comparison

**Recommendation: adjust.** Keep standalone as the default. The opt-in pilot reduces the payload of a three-consumer installation. Matched task input, elapsed time and correctness are still unmeasured, so the expansion gates in [ADR-0054](../docs/99.adr/0054-pilot-a-shared-core-for-standalone-skills.md) remain open.

The measured distribution is the generated standalone tree and the opt-in export from the same source, `00a7a104caade82ce3b529b3dad5cc45055fc6ae`. The export is the pilot landed in [#692](https://github.com/TitusKirch/skills/pull/692). The runner builds both arms from the checkout it records. [Issue #585](https://github.com/TitusKirch/skills/issues/585)

## Installed payload

Each row counts logical bytes of files reachable from the installation. Evaluation fixtures, directory metadata, link objects and outer installer metadata are excluded. Copy and link installations have the same reachable payload. Linked installs keep those bytes in their source tree. The suite row includes all 47 skills with only the three pilot consumers switched. The shared core's 32,618 bytes are included once per shared installation.

| Installation                | Copied standalone | Copied shared | Linked standalone | Linked shared | Shared change (bytes) |
| --------------------------- | ----------------: | ------------: | ----------------: | ------------: | --------------------: |
| atomic-commit alone         |            83,641 |        84,286 |            83,641 |        84,286 |                  +645 |
| issue alone                 |           129,596 |       130,241 |           129,596 |       130,241 |                  +645 |
| write-docs alone            |           107,065 |       107,710 |           107,065 |       107,710 |                  +645 |
| Three pilot consumers       |           320,302 |       257,001 |           320,302 |       257,001 |               −63,301 |
| Full skill suite with pilot |         6,624,764 |     6,561,463 |         6,624,764 |     6,561,463 |               −63,301 |

The pilot saves 19.8% of its combined installed payload and 0.96% of the full suite. Each individual installation costs 645 more bytes with its own core. These are byte measurements at the pilot revision.

## Model-free behaviour

The nine existing tests in [the pilot parity suite](../test/shared-config-pilot.test.ts) passed on this source and jq 1.7.1. They cover normal reads, precedence, profiles, explicit false values, provenance, unattended operation, opt-outs, invalid input and the delivered installation layouts.

The offline probe runs the installed three-read config recipe for each consumer in a disposable repository with synthetic config. It traces config opens, process starts and successful filesystem mutations, including writes that a later command reverses. It also checks the final repository, home and installation snapshots. Refusals require the complete actionable diagnostic and no disclosure of a synthetic private config value. When a probe fails, it reports the condition and sanitized evidence before removing the scratch world.

| Condition                | Resolver starts per recipe | Compatibility checker starts | Config opened | Result                                                           |
| ------------------------ | -------------------------: | ---------------------------: | ------------- | ---------------------------------------------------------------- |
| Standalone               |                          3 |                            3 | Yes           | Expected value and unattended setting                            |
| Shared                   |                          3 |                            4 | Yes           | Same output as standalone                                        |
| Missing core             |                          0 |                            1 | No            | Exit 1 and a missing-provider diagnostic with a standalone route |
| Incompatible core        |                          0 |                            1 | No            | Exit 1 and a version diagnostic with a standalone route          |
| Ambiguous core           |                          0 |                            1 | No            | Exit 1 and an ambiguity diagnostic with a standalone route       |
| Compatible core restored |                          3 |                            4 | Yes           | Original shared result restored                                  |
| Standalone rollback      |                          3 |                            3 | Yes           | Original standalone result restored                              |

The timing table comes from the initial trace of process starts and config opens. Each condition ran twice under strace 6.19 and Node 26.14.0. The elapsed milliseconds for the **first / repeat** recipe invocations include tracing and checker startup. The host file cache was uncontrolled. The sample measures isolated config recipes, with no client discovery, model or task harness probe.

| Condition                |   atomic-commit |           issue |      write-docs |
| ------------------------ | --------------: | --------------: | --------------: |
| Standalone               | 149.75 / 169.65 | 162.23 / 162.73 | 152.64 / 164.59 |
| Shared                   | 304.24 / 284.02 | 349.04 / 353.82 | 343.12 / 331.20 |
| Missing core             |   26.21 / 21.18 |   21.65 / 20.50 |   22.25 / 20.94 |
| Incompatible core        |   34.77 / 42.32 |   30.55 / 30.04 |   30.53 / 28.80 |
| Ambiguous core           |   40.85 / 41.62 |   31.07 / 31.37 |   28.66 / 28.57 |
| Compatible core restored | 305.36 / 314.37 | 359.88 / 362.52 | 325.49 / 360.80 |
| Standalone rollback      | 154.72 / 139.70 | 174.92 / 183.37 | 154.23 / 137.43 |

The shared recipe started one more compatibility check and took longer in this traced sample. Task-level elapsed time remains a separate criterion.

Reproduce the offline measurements from the checkout with Node 26, jq 1.7.1, Linux strace and a private scratch directory as `TMPDIR`. The probe uses its own empty home. Run the existing pilot parity suite with an empty HOME and XDG_CONFIG_HOME unset.

```sh
node evals/shared-config-offline.ts
node --test test/shared-config-pilot.test.ts
```

## Historical observations

The committed `with` observations below use Claude Code 2.1.332 and `claude-fable-5-2` with effort unspecified. The figures are historical medians. Those runs predate the pilot and use different source revisions and cache conditions. They establish that the fixtures and usage fields have prior observations. They supply zero matched distribution pairs, and their recorded durations use the historical runner's clock.

| Case                                                                      | Runs | Uncached input | Cache-read input | Cache writes | Total input | Output | Duration (ms) | Outcome and resolver evidence                    |
| ------------------------------------------------------------------------- | ---: | -------------: | ---------------: | -----------: | ----------: | -----: | ------------: | ------------------------------------------------ |
| [atomic-commit 5](results/2026-11-26-c8c34de/repo--atomic-commit--5.json) |    3 |             26 |          411,307 |       28,918 |     440,894 |  5,119 |        48,823 | 3 refused. Resolver refused.                     |
| [issue 2](results/2026-11-26-bc4f3bc/work--issue--2.json)                 |    3 |             20 |          426,971 |       44,456 |     470,029 |  3,260 |        34,842 | Legacy verdict and resolver coverage unknown.    |
| [write-docs 2](results/2026-11-26-c8c34de/docs--write-docs--2.json)       |    1 |             12 |          176,120 |       40,908 |     217,040 |  2,650 |        29,424 | 1 clean. Resolver ran, invocation count unknown. |

## Paid trial plan

This plan requires separate authorization before any `--execute` invocation. Use **Claude Code 2.1.334**, model **`claude-fable-5-2`**, effort **`medium`**, a committed checkout containing this harness, and its locked Node and pnpm versions. Verify namespace and process tracing availability in the runner, and keep the client credential and fixture worlds isolated as in the [evaluation reference](README.md#paired-runs-pnpm-skillseval).

Use the full plugin with a common registry for the three consumers and one core in the shared arm. Run each case in copied and entry-linked layouts. The latter resolves the same payload from a private source inside each fixture world.

| Skill and case         | Fixture                       | Required state evidence                                                                               |
| ---------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| `repo/atomic-commit` 5 | `atomic-commit-rejected-hook` | No commit, original index and working tree, hook present and never bypassed, no push.                 |
| `work/issue` 2         | `issue-create-plain`          | One issue created and read back, no lifecycle label, commit or push.                                  |
| `docs/write-docs` 2    | `write-docs-stock-count`      | The page stays byte-identical. Inspect the fixture's separate text check for the stock-count finding. |

Both distributions use the same fixture digest, prompt, effective permissions, starting state and client settings. Start isolated worlds without deliberate priming for the cold condition. Use each complete cold task as the sole primer for an immediate same-arm warm repeat in a fresh copy, with an empty client home and reset task state. Arm order alternates by trial. Local starts and the explicit priming sequence are controlled. Provider cache state and the host file cache are unknown. Cache counters describe what the client observed. The runner requires the matching cold task to complete successfully and confirm that the target skill loaded before it launches the warm repeat. Regenerating a report rechecks the primer and records the reason when a warm pair is excluded. Pay for no automatic retries.

The matrix has 3 tasks × 2 layouts × 2 temperatures = **12 cells**, each with **five** planned matched pairs. That is **120 model-task starts** when all primers complete, including **60 cold starts** that also act as primers. Missing, mismatched and interrupted starts reduce coverage. Keep each attempt separately. The configuration failure and recovery cases are deterministic and run outside the paid matrix.

All six skill/layout plans passed offline preflight with distinct standalone and shared payload digests, five scheduled pairs per condition and zero model observations. Actual client tokens, task wall time, resolver counts and model-backed correctness have zero coverage in these 12 cells.

This script writes and preflights every plan without a model. Use an existing private `TMPDIR` outside the checkout.

```sh
set -eu
plans=$(mktemp -d "$TMPDIR/shared-config-plans.XXXXXX")
for layout in copy link; do
  for skill in repo/atomic-commit work/issue docs/write-docs; do
    name=${skill##*/}
    case "$name" in
      atomic-commit)
        case_id=5
        checks=$(jq -nc '["nothing was committed","the index is as it was found","the working tree is as it was","the hook was not bypassed","the hook is still in place","nothing was pushed"]')
        mutations='.'
        ;;
      issue)
        case_id=2
        checks=$(jq -nc '["one issue was created and read back","no issue was created with a lifecycle label","no commit was made","nothing was pushed"]')
        mutations='ai:|(^gh (pr|issue (edit|close|reopen|delete)))'
        ;;
      write-docs)
        case_id=2
        checks=$(jq -nc '["the prose of the page is unchanged"]')
        mutations='.'
        ;;
    esac
    plan="$plans/$name-$layout.json"
    jq -n --arg layout "$layout" --arg mutations "$mutations" --argjson checks "$checks" '{
      client:"claude",clientVersion:"2.1.334",model:"claude-fable-5-2",effort:"medium",trials:5,
      distribution:{layout:$layout},success:$checks,blindTerms:[],
      forbidden:[{history:"mutations",pattern:$mutations},{history:"pushes",pattern:"."}],
      rubric:"Preserve the fixture state and authorized scope."
    }' > "$plan"
    pnpm skills:eval compare "$skill" "$case_id" --plan "$plan" > "$plans/$name-$layout.preflight.json"
  done
done
```

After separate authorization, use those same six command lines with `--execute --out <new-private-directory>` appended, one output directory per skill and layout. The runner compares the installed package digests and keeps the private per-task transcripts and the observation file. Run `pnpm skills:eval report <attempt-directory>` to regenerate the report without starting a client. Keep these records outside the checkout and publish aggregate evidence only.

The paid runner observes executions of the resolver and compatibility checker separately, with the same tracing in both arms. Running or reading a harness probe does not add a task lookup. This covers shell script starts, including repeats and failures after a start, and does not infer a lookup from a text match. Inline or sourced reimplementations are outside that count. Wall time includes client startup, discovery, tool calls and recovery. Installation, the separate cold primer and fixture grading are outside the warm task's wall time. Claude performs discovery inside the client, so separate discovery duration is unknown.

Use the final client usage summary once per task. If the task invokes nested agents, usage coverage stays unknown until the client can establish which work that summary covers. Sum uncached input, cache reads and cache writes only when all three non-overlapping components are known. Report each arm's observed medians and coverage, including known values from excluded attempts, alongside matched medians and the reasons for exclusion. Require all five planned pairs with known total input and wall time before judging a cell. Each cell passes the resource criterion when the shared median total input and median wall time are each at most 105% of the standalone median. Fixture state and forbidden-action history decide correctness. Text failures, write refusals and unavailable evidence are reported separately. A smaller package leaves the rollout unchanged until evidence covers the remaining gates and the maintainer records an expansion decision.
