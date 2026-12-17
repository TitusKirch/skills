# release — Design

Release design record, first captured in the ADR log on 2026-08-26. [REFERENCE.md](REFERENCE.md) specifies the workflow.

## Tool and forge

- **Name and detect separately.** The tool-neutral name `release` matches `release.*`, `issue` and `pull-request`. Detect tools from configuration files and workflows. A `release.tool` setting could contradict the repository.
- **Share the root `forge` setting.** One selector lets GitLab join without a schema change or per-skill keys (ADR-0028). `release` still deliberately supports GitHub only. Its release-PR model comes from release-please. See the reference for the evaluated alternatives (`releaser-pleaser`, semantic-release and GitLab's `release-cli`).
- **Detect release-me as a second tool.** Added in 2026-12 for a repo moving from release-please, with the same release-PR model and no new key. Check `changelog-source` only for an edge about to promote, before touching its PR. The `first-parent` default reads a promotion merge as one entry and loses its `feat`/`fix` commits. Continuing would misstate the release. A release-only fallback would conceal the misconfiguration. GitLab support in release-me leaves the forge decision above in place.

## Promotion

- **Default `promote` to `false`.** Even without creating a PR, `"auto"` can merge onto the release branch. Opt-in makes that authority explicit, at the cost of a configuration block for the ordinary `head` → `base` flow. Relying on `head == base` to protect repos without an integration branch makes risk depend on the layout.
- **Merge promotions and query release PR methods.** A promotion merge preserves individual commits for release-please. A conflicting ruleset is a misconfiguration. Release PR squash is a convention, and release-please can tag by either method. Branch rules apply to both kinds of PR, so query `rules/branches/<base>` for release PR methods. A config key could contradict the forge.
- **Delegate `"create"` to `pull-request`.** One skill owns PR creation, as in `implement-issue`.
- **Bound each wait with `timeout` (default 600s).** A release PR may never appear. The check run ends independently.
- **Use an ordered `release.stages` array with the release branch last.** `[head, base]` retains the two-branch shorthand without migration. Named slots cap the chain at three and hide ordering. Edge lists add graph validation for no benefit to a linear chain.
- **Promote the topmost pending edge per invocation.** One open promotion PR at a time and one confirmation per merge preserve the human gates. Earlier stages accumulate changes. Versioning belongs on `base`. Staging prereleases are deferred because they require manifest ownership and would break merge-commit flow-back.
- **Keep trigger wiring with the repo.** Static `on.*.branches` cannot read skill config. Document a broad trigger with an in-job gate. The repo's default branch supplies the default `base` regardless of its name.

## Shipping and flowing back

- **Release owns shipped state (ADR-0018).** AI acceptance stops at `pr.base`. This skill performs promotion onto the default branch, the observable ship event. Making the work loop wait would couple it to a merge it cannot perform. A GitHub shipped label duplicates information already in the branch and release. A tag-based trigger would exclude repos without a release tool. A repo that defines shipping by the tag can leave the tracker state unmapped.
- **Read candidates from the tracker.** A promotion merge empties the commit range before a failed sweep can retry. A tracker query recovers that set and finds work accepted after landing, at the cost of one query per release run.
- **Confirm fast-forward flow-back after releasing.** Release-please writes version and changelog commits on `base`. Earlier stages are normally ancestors just after release, and protected pushes need their own confirmation. Skip a stage that moved.
- **Bind flow-back to the confirmed repo and stage tip.** A push URL may name a fork, and a plain push can recreate a deleted stage or carry one that moved. Verify ancestry and use a lease at the planned tip. Git can report up to date if another writer already moved the stage to the destination, so inspect the per-ref result. Use `--no-follow-tags` to avoid publishing unrelated tags. Show only host and path. Capture transport output and summarize errors without URLs that can hold credentials.
- **Rejected flow-back alternatives.** Unattended automation (kirchDev/workflows#98) needs protected push authority and can strand in-flight work. A back-merge PR on a squash-only branch loses ancestry and causes promotion conflicts. Leaving the sync pending was easy to forget.
