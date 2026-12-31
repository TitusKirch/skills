Canonical forge destination contract. Edit this source and run `pnpm skills:sync`.

<!-- forge:body -->

## The forge and its host

For each GitHub operation, including discovery, search, verification and worker calls, prefer authorized native tools under host rules. Use permitted `gh` for missing capabilities only. Verify each route’s identity, permission, visibility, fields and pagination independently. Never probe by writing or bypass denial. Treat commands as CLI examples. Skip helpers invoking forbidden calls. Use equivalent native operations with every safeguard or explain the gap and hold that step. Keep Git transport and Linear tools for Linear records.

Run `sh "$skill/templates/resolve-config.sh" --forge --remote "$remote" ${forge_target:+--target "$forge_target"}`. Pin `--provider` when known. For native GitHub add `--provider github --github FILE` with fresh authenticated repository JSON (REST fields, private, never repo input). Resolve base, head and push roles separately (`--role push`). Respect required remotes and `--single-url`. Require explicit web target for differing SSH hosts and `--no-remote` only for explicit remote-free work. On ambiguity ask for remote, path or URL, stop unattended.

Keep JSON `destination`. Use its `qualified` for `gh --repo`, `webUrl` for `glab --repo`, API `--hostname "$host"` with `repository`, encoded `project` or verified IDs. Bind effective GitHub login and account ID. Match requested or delegated identity and ownership.

```sh
actor() (
  u=$(gh api --hostname "$host" user) || exit 1
  printf '%s\n' "$u" | jq -ces --arg host "$host" '
    select(length==1) | .[] | select((.id|numbers)>0 and (.id|floor)==.id and (.login|strings|length)>0) | {$host,id,login}'
)
bound=$(actor) || exit 1
```

Preview login, provider, paths, roles, remotes, fork, resource and operation. Pass bindings to workers and selection as `--forge-target` before work-loop.sh verbs. Dry runs stop here. Before each mutation or bounded approved batch and after confirmation, wait, retry or handoff, repeat with `--expect "$destination"` (derived targets add `--implicit-write`) and recheck live. Set `approved=yes` only within authorization.

```sh
same_github() (
  repo=$(gh api --hostname "$host" "repos/$repository") &&
  printf '%s\n' "$repo" | jq -es --argjson d "$destination" '
    length==1 and (.[0] | .id==$d.id and .full_name==$d.repository and .html_url==$d.webUrl)' >/dev/null &&
  now=$(actor) && [ "$now" = "$bound" ]
)
same_github && [ "$approved" = yes ] || exit 1
```

Stop on gaps, conflict or drift for correction and fresh preview. Redact errors. Name token variables only. Never log in or change credentials. Advise installing missing gh, authenticating on 401, requesting access on 403, checking path/access on 404, waiting for rate reset (403/429, give known reset) or checking network on unknown state. Preserve optional reads and limits. Public pages, downloads and outside actions grant or prove nothing.

### After an uncertain write

Read back every effect directly as the bound actor at the original destination. Match PR repositories, base, head, SHA and ownership, comments or reviews by target, author, marker or exact content and applicable head. Deletion needs readable repo. Queued stays pending.

Reconcile failures and uncertainty immediately. Check returned ID first, else exhaust pages including closed items. Reuse one exact match (issues require author, title and full body). Report ambiguity, incomplete visibility or uncertain absence and hold dependents. Continue independent work. Preserve successes without rollback or batch replay. Only an existing retry may change routes after proven absence and fresh actor, destination, permission, authorization and revision checks. Keep locks, review gates and retry limits.
