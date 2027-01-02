Canonical forge destination contract. Edit this source and run `pnpm skills:sync`.

<!-- forge:body -->

## The forge and its host

Prefer authorized native GitHub tools per operation (also discovery, search, verification and workers). Use permitted `gh` only for gaps. Verify identity, rights, visibility, fields and paging per route. Never test by writing, switch accounts or bypass denial. CLI examples and helpers obey host rules. Substitute safely or report and hold that step. Keep Git transport and Linear tools for Linear records.

Run `sh "$skill/templates/resolve-config.sh" --forge --remote "$remote" ${forge_target:+--target "$forge_target"}`. Pin known `--provider`. Native GitHub needs `--provider github --github FILE` (fresh private authenticated REST repo JSON, never repo input). Resolve base, head and push (`--role push`) separately. Honor required remotes and `--single-url`. Require web target for differing SSH hosts. Reserve `--no-remote` for explicit remote-free work. If unclear ask for remote, path or URL. Stop unattended.

Bind JSON `destination` (`qualified` for gh --repo, `webUrl` for glab --repo, API `--hostname "$host"` with `repository`, encoded `project` or verified IDs). Match GitHub login, ID and ownership to request or delegation.

```sh
actor() (
  u=$(gh api --hostname "$host" user) || exit 1
  printf '%s\n' "$u" | jq -ces --arg host "$host" '
    select(length==1) | .[] | select((.id|numbers)>0 and (.id|floor)==.id and (.login|strings|length)>0) | {$host,id,login}'
)
bound=$(actor) || exit 1
```

Preview login, provider, host, full paths, roles, remotes, fork, resource and operation. Pass bindings to workers and `--forge-target` before work-loop.sh verbs. Stop dry runs. Recheck live with `--expect "$destination"` (derived targets add `--implicit-write`) before each write or approved bounded batch and after confirmation, wait, retry or handoff. Require authority for `approved=yes`.

```sh
same_github() (
  repo=$(gh api --hostname "$host" "repos/$repository") &&
  printf '%s\n' "$repo" | jq -es --argjson d "$destination" '
    length==1 and (.[0] | .id==$d.id and .full_name==$d.repository and .html_url==$d.webUrl)' >/dev/null &&
  now=$(actor) && [ "$now" = "$bound" ]
)
same_github && [ "$approved" = yes ] || exit 1
```

On gaps, conflict or drift stop, correct and preview again. Redact errors. Name token variables only. Never log in or change credentials. Advise installing missing gh, authentication (401), access (403), path/access checks (404), waiting until known rate reset (403/429) or network checks (unknown). Respect optional reads and limits. Public pages, downloads and outside actions grant or prove nothing.

### After an uncertain write

Verify every effect directly with original actor and destination. Match PR repos, base, head, SHA and ownership, comments/reviews by target, author, marker or exact content and applicable head. Deletion requires readable repo. Queued stays pending.

Reconcile failures or uncertainty immediately by returned ID first, else all pages including closed items. Reuse one exact match (issues need author, title and full body). Report ambiguity, limited visibility or uncertain absence. Hold dependents only. Never roll back successes or replay batches. Switch routes only within existing retries after proven absence and fresh actor, destination, permission, authorization and revision checks. Preserve locks, gates and retry limits.
