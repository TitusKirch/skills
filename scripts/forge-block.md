Canonical forge destination contract. Edit this source and run `pnpm skills:sync`.

<!-- forge:body -->

## The forge and its host

Verify the operation's remote with `sh "$skill/templates/resolve-config.sh" --forge --remote "$remote" ${forge_target:+--target "$forge_target"}`. Keep the authenticated result as `destination`. Bind `provider`, `host`, `repository`, `qualified` (host and full path), `webUrl`, `remote` and GitLab's encoded `project` from it. Show forks using `fork`.

Resolve base, head and push separately where they differ. Add `--role push` for pushes and `--single-url` where required. Keep the operation's remote rule and stricter checks. Pass `--provider` for a native tracker or provider-specific operation. Linear and local need forge evidence only for code-host operations.

Report missing or ambiguous evidence. Ask the operator for a remote, qualified repository or URL, or stop unattended. An SSH endpoint with a different web address needs a verified explicit web target. Use `--no-remote` only for explicit operations needing no remote. Carry the selection into rechecks and worker hand-offs. For `work-loop.sh` pass it before the verb as `--forge-target`.

Use `gh … --repo "$qualified"` or `glab … --repo "$webUrl"`. API calls use `--hostname "$host"` and the bound path or verified IDs. Preview the provider, host, full path, remote and resource before each write or approved batch, including source and target roles. Repeat the resolver call with `--expect "$destination"` before mutation and after confirmation or a wait. Add `--implicit-write` for a target derived from operation data. Stop on changed evidence or a conflicting active legacy value for an implicit write. Keep permission and confirmation checks. Read uncertain writes back at the original destination.
