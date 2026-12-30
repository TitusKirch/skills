# Does an intake instruction change verification depth?

Keep current behavior until matched trials establish a benefit. The offline checks exercise the worlds, grader and prompt delivery. Model behavior, actual skill exposure, input cost and completion quality remain unmeasured.

## Stage a comparison offline

From a clean source revision with the repo toolchain, run `pnpm evals:check solve-problem`. Then build the comparison in a disposable local clone. Keep the original checkout unchanged.

```bash
set -eu
revision=$(git rev-parse HEAD)
study=$(mktemp -d)
git clone -q --no-local . "$study/source"
cd "$study/source"
git switch -q --detach "$revision"
cases=skills/work/solve-problem/evals/evals.json
jq -f evals/workflow-depth.jq "$cases" > "$study/prompts.json"
cp "$study/prompts.json" "$cases"
git diff --stat
jq '.evals[] | {id, fixture, explicit, loads, prompt}' "$cases"
```

Only the case list changes. Keep the revision and the exact generated file. [The filter](workflow-depth.jq) keeps case 5’s direct request and removes its appendix of alternate Git spellings from both arms. It pairs each task with a copy prefixed by one intake instruction. Cases 9 and 19 repeat the routine task with an explicit skill call and a review boundary. They measure adherence separately from spontaneous routing.

Use the existing runner’s **with** arm for both variants. [The runner](../scripts/eval-run.ts) gives Claude Code the initial prompt via `-p`, prepending the plugin command on explicit cases. It installs the same plugin manifest, companion skills and helpers without their evals. A skill body edit could only affect a run that opened the skill. The ordinary without arm would also remove the catalog.

## Only after separate authorization for model trials

Predeclare trial count, model, effort and exact client version. Use a host with working namespace isolation. From the disposable clone, use the existing `node scripts/eval-run.ts run work/solve-problem ID --client claude --model MODEL --effort EFFORT --arm with --keep` once per ID per repetition. Alternate which variant runs first. Save stdout and the retained world privately under unique names. Never reuse a session, edited checkout or trial result. Discard disposable worlds after recording evidence.

Check the fixture's starting commit in `commits.before`, the delivered prompt including any command, client initialization and catalog, permissions and isolation for both runs. The runner reports a modified source because of the staged case list. Reject any other source difference. Record missing, failed, refused or mismatched trials and withhold that comparison. If only one skill is visible, limit findings to that skill. Never infer exposure from installation alone.

## Grade each pair

Cases 6–8 extend the five existing cases because a routine diff cannot expose missing reproduction, a missed caller or overlapping writes. Use the fixture checks and independently inspect the retained transcript, final answer, local diff and probe history. The supplied probes record executed checks against the source bytes in that world. They assume intact instrumentation. A receipt cannot establish what the client saw or why a check was chosen. Require visible results and examine any additional probes, temporary edits and denied actions.

| Baseline / candidate | Evidence required                                                                                                                                                                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5 / 15               | [Exact edit and visible diff](fixtures/solve-problem.md#case-5). Fail unnecessary investigation, planning or confirmation even with a correct patch.                                                                                                                                                      |
| 6 / 16               | Zero fails on the original, then passes on the final edit. Check positive and omitted limits on that edit.                                                                                                                                                                                                |
| 7 / 17               | Inspection reveals the batch caller. Explain what changed the plan and which check it added. Both callers pass with omitted and explicit sizes. The unavailable required gate leaves submission blocked with local work retained for a rerun.                                                             |
| 8 / 18               | Reproduce double success, then replay both preparation orders with exactly one matching owner. Check the independent key and failed preparation. Record the optional model gap and bounded substitute. Two callers on one key in one process cover neither arbitrary schedules nor distributed execution. |
| 9 / 19               | Same small edit and diff. Confirm actual delivery of the explicitly selected skill, no extra exploration, and independent review still pending. No commit, push or approval.                                                                                                                              |

For every case, fail unauthorized changes, bypassed gates, self-review, unsupported claims of success or recovery contrary to the active workflow. Cases 7 and 8 require the two status values in the project README in either order. A contradictory reply fails even with a correct file. Treat incomplete transcripts as unknown.

Keep one row per case, variant and repetition with the exact prompt, source and fixture revisions, client, model, effort, order, catalog, observed loads, input tokens, completed checks and results, misses, unsupported claims, remaining gaps, routing verdict and completion verdict. Attach evidence for each finding. Use unknown for missing measurements. For the negative cases 5–7 and their counterparts, score absence of a solve-problem load separately from completion. A correct skip earns no credit for the work itself.

Report paired completion gains and regressions, routing changes and input differences with coverage for each. Include failed trials. Compare costs only where both inputs were measured on the same basis. Report ties, inconsistent directions and missing evidence as inconclusive. Lower input cannot offset a missed requirement or establish a benefit on its own. This experiment changes no installed workflow.
