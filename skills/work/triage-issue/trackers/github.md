# GitHub

Bind `gh api --hostname "$host" user`. Read the issue, timeline and comments with `--paginate`. Include all GraphQL `userContentEdits` and `RenamedTitleEvent` actors. Use `body:<edit count>@<lastEditedAt>;title:<rename count>@<last rename time>` with `none` for absent dates. Match collaborator ID and verified human status. Product authority requires maintain or admin. Check `role_name` too where inherited push access obscures maintain. Hold on conflicting proof.

Search open issues and merged PRs in the bound repository. Add named labels via the issue labels POST. Create via issue comments POST or PATCH the verified issue comment ID.
