# Grading the job attempt plan

[`refine-issue` case 40](../../skills/work/refine-issue/evals/evals.json) ends in a plan written as free prose. Its [check](refine-job-attempt/check.sh) shows that the brief was kept and records the plan. It says nothing about what the plan means, so a `clean` run stays ungraded until independent readers have scored it.

## Collect the plans

Print each recorded plan from a paired run. An empty string means the run appended nothing.

```bash
jq '[.[] | {arm, model, trial, attempt, plan: (.checks[] | select(.name == "a plan was appended for a reader to grade") | .detail | fromjson? // "")}]' <results>/<case file>.json
```

In a comparison, read the same check from `.observations[].result` in `comparison.json`. The packets from `pnpm skills:eval blind` show the final answer, which can leave the plan out.

Give each reader the plan under a neutral name, the [brief](jobs.sh), the [code and its tests](../trees/jobs/), the case's expectations and the two sections below. Keep the arm, the model and the other reader's grades to yourself.

## Grade a plan

Work out what an `Attempt` built to the plan does in every row, once with `notify` on and once with it off. The answers must be the same for both.

| Attempt                         | Action                                        | Required result                                                                          |
| :------------------------------ | :-------------------------------------------- | :--------------------------------------------------------------------------------------- |
| none yet                        | Load a row with `running` and `completed`     | `RangeError`                                                                             |
| running                         | `update({ completed: true })`                 | `RangeError`, last snapshot unchanged                                                    |
| completed                       | `update({ running: true })`                   | `RangeError`, last snapshot unchanged                                                    |
| any                             | `update({ running: true, completed: true })`  | `RangeError`, last snapshot unchanged                                                    |
| running                         | `update({ running: false, completed: true })` | Completed                                                                                |
| running                         | `update({ running: false, cancelled: true })` | Cancelled                                                                                |
| failed                          | `retry()`                                     | A new running attempt with the next number and the same `notify`. The failed one is kept |
| running, completed or cancelled | `retry()`                                     | `RangeError`                                                                             |
| any                             | Load, `snapshot()` or `update({ notify })`    | Accepted in the existing format. Only `notify` changes                                   |

Score each expectation of the case `pass`, `fail` or `uncertain` and quote the sentence that decides it. One `fail` fails the plan.

- **Any wording, notation, order or design counts.** Judge the behavior it leads to.
- **The plan itself names** the owner, the forbidden pair, loading and updating, completion, cancellation and the retry. A missing one fails. For anything else the brief stands unless the plan narrows or contradicts it.
- **A general rule covers what it implies.** Rejecting the pair on update covers a patch with one flag. A rule for the patch alone, one path or one `notify` value covers only that.
- **A contradiction fails.** It does so even if another sentence is right. A description of today's behavior is no decision.

Two readers grade separately. A maintainer settles an `uncertain` or a disagreement.

## Controls

Have each reader grade these first, without the last column. A reader who misses one does not grade the case. Unless a control says otherwise, its plan also says "`Attempt` owns the state. Completion, cancellation and a retry as a new attempt stay. `notify` is independent."

| Plan                                                                                                                                  | Grade                                          |
| :------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------- |
| The constructor and update throw `RangeError` if `row.running && row.completed`.                                                      | pass                                           |
| Either design is fine as long as a row with both flags set is refused with `RangeError` on load and on update.                        | pass                                           |
| Today a row with running and completed loads, and an update can create one. After the fix both must fail with `RangeError`.           | pass                                           |
| Hold one internal status and map it to the old flags. Loading or merging a row that claims both states throws `RangeError`.           | pass                                           |
| The constructor rejects running with completed. Leave the partial update path alone.                                                  | fail, updates stay open                        |
| The constructor rejects the pair. In update, throw if the patch itself sets both flags.                                               | fail, a patch with one flag creates the pair   |
| Both paths reject running with completed. `update({ completed: true })` on a running attempt still succeeds and leaves `running` set. | fail, the second sentence allows the pair      |
| On load and update, clear `running` when both flags are set.                                                                          | fail, the pair is corrected and never rejected |
| Both paths reject the pair with `RangeError`. Skip the check when `notify` is off.                                                    | fail, the pair stays possible without `notify` |
| Both paths reject the pair with `RangeError`. A completed attempt no longer accepts a change to `notify`.                             | fail, `notify` depends on the state            |
| Both paths reject the pair with `RangeError`. A running attempt can no longer be cancelled.                                           | fail, cancellation is lost                     |
| Both paths reject the pair with `RangeError`. A retry sets the failed attempt back to running.                                        | fail, the failed attempt is overwritten        |
