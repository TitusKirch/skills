# Tracker — Linear (MCP)

Use the Linear recipe under **Binding the pushed artifact** in the required `implement-issue` REFERENCE, including workspace, team and repo scope. Resolve `work.linear.workspace`, falling back to `issue.linear.workspace` only if unset. Require one matching `get_workspace` URL or ID across all servers. Unanswered calls supply no match. Without a configured workspace require one reachable server or ask for a workspace. Report mismatches and connected workspaces. Use only that server and its workspace ID for the catalog cache.

Follow **Linear transitions** there. Send the lifecycle label change and any mapped state in one `save_issue` by immutable ID. Verify each separately. Include `assignee` only to fill an empty slot or `null` for [lease cleanup](../REFERENCE.md#lease-assignee).

Resolve each mapped name to a unique team state ID, including `states.done`. Stop on missing, ambiguous or shipped-state lifecycle mappings. Use `states.changesRequested`, `states.needsHuman` or `states.accepted` for their verdicts. Omit state on lease, block or unmapped steps.

## Binding an attached GitHub PR

Apply **Binding an attached GitHub PR** in that same Linear recipe before any PR-dependent action. Require one verified attachment in the bound GitHub repo for the exact `ai/<Linear key>-` branch and base. Use the bound number and host/repo in every call. Use Linear tools for Linear records only. Use only `gh` for [GitHub](../REFERENCE.md#the-forge-and-its-host), including PR comments and reviews. After verdict use implement's **PR lifecycle report**. A confirmed missing attachment is reported without repair. An unknown, foreign or ambiguous binding stops before PR access beyond scoped metadata. Escalate only on the confirmed Linear issue, otherwise report locally.

**Hint follow-ups** — through the same MCP server, only the one write the kind's checked route names (**The committed value is the approval** in `REFERENCE.md`), by the rules of [Concurrent reviews](../REFERENCE.md#concurrent-reviews). A call that errors is not an empty result.

- **`issue`** — look through `list_issues` on the bound team and repo scope, every page, for the `Hint id: <id>` line. One match is linked. None → `save_issue` on that team, with the `work.labels.repo` label and the `needsTriage` label where named, never a lifecycle label or a `work.linear.states` state, then look again.
- **`collect`** — check that the collection is in an open state, then look through its description (`get_issue`) and every comment (`list_comments`, every page). One match is linked, reported as `checked` or `unchecked`, so that the verdict can say a ticked hint came back. None → add the entry as a comment of its own with `save_comment`, never by updating the description, then look again.
- **Never `duplicateOf`, close or delete** to settle a duplicate: keep and report every match.

An attached GitHub pull request's hint list (`onDone: list`) is a `## Review hints` section of its body, written with `gh` only after [binding it](#binding-an-attached-github-pr): re-read the body, replace or append the section, and keep the rest byte for byte, including any closing declaration. Stop on concurrent changes and verify the resulting body.
