# Tracker — GitHub (`gh`)

The **GitHub** branch of the work loop — reached when `work.tracker` (falling back to `issue.tracker`) resolves to `github`. Everything a run needs whatever its tracker stays in `REFERENCE.md`.

- **Lifecycle** — labels are case-insensitive. Use one `gh api -X PATCH repos/<owner>/<repo>/issues/<n> --input <json-file>` for the label move and any [lease assignment change](../REFERENCE.md#lease-assignee). Build `labels` from the fresh issue, preserving unrelated labels. Include `assignees` only when changing it, preserving every other login. Read back the issue and check paginated events for intervening assignments. Separate label and assignee events alone do not prove a common write on recovery.
- **Dependencies** — `blockedBy` / `parent`, GraphQL-only (see **Dependency ordering** in `REFERENCE.md`).
- **Mutex** — the `mutex: <group>` label convention (GitHub has no order-free relation); read straight off the labels `gh issue list --json …,labels` already returns, so it costs no extra call (**Parallel-batch mutex** in `REFERENCE.md`).
- **Eligible** — `sh "$skill/templates/work-loop.sh" select` (**Selection query** in `REFERENCE.md`).
- **PR link** — `Closes #<n>` in the PR body links the PR to the issue, and auto-closes it on merge **into the default branch only**. With a non-default `pr.base` (e.g. `dev`) that merge fires neither, so the keyword is **traceability, not the route to `accepted`** (**Terminal `accepted`, and what `awaitingReview` / `reviewing` mean now** in `REFERENCE.md`).
- **Reconcile** — find an issue's pull request through the issue's timeline and bind it before using it (**Binding the pushed artifact** in `REFERENCE.md`). `closedByPullRequestsReferences` is **not** the lookup: it stays empty for a pull request merged into a non-default base.
- **Approved revision** — the three facts of **Which revision the label approved** in `REFERENCE.md`, read before the claim by one command. Its last argument is the label the issue is claimed from, `approved` or `changesRequested`, or `rerun` on an explicit re-run of a blocked issue and before `approved` is set back:

  ```sh
  sh "$skill/templates/work-loop.sh" approved github <n> approved
  ```

  The verdict decides what the run works from:

  | `approved`   | What it means                                                                                                                                        | The run                                                                                                                                                                                                               |
  | :----------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `current`    | Nobody edited the body after the approval.                                                                                                           | Works from the body — once `approval.login`, and `approval.opened.login` where given, is settled by `repos/{owner}/{repo}/collaborators/<login>/permission`, as author authority says.                                |
  | `revision`   | The body was edited since; `text` is the body as it was approved, `later` every revision since, in order.                                            | Works from `text`. Each entry of `later` is judged by **its own** editor: an authorized editor's revision adds what it changed against the one before, an entry with no `editor` or an unauthorized one adds nothing. |
  | `unreadable` | The approved text cannot be shown — the history is incomplete, summarised, or the revision was deleted.                                              | Stops: `escalated` with a comment saying which revision could not be read. Never from the newer text.                                                                                                                 |
  | `none`       | The label is not on record as standing — it was never set through an event, or was taken off again; on a re-run, neither opening label was ever set. | Not eligible; nothing was approved. On an `implementing` issue the claim took it off: the **resume** stop of step 3.                                                                                                  |

  A non-zero exit is a failed read, not a verdict: before a claim the issue is left as it is.

- **Label sync** — if the repo mirrors labels to Linear, that is the **integration's** job; the agent writes only the GitHub side. Never double-write.
