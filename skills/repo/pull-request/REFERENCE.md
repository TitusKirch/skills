# pull-request — Reference

Use [the forge contract](#the-forge-and-its-host) for the base and push destination. Keep the recipe’s remote and fork checks.

## Detecting conventions

### Forge + base branch

```bash
# GitHub
gh repo view "$qualified" --json nameWithOwner --jq .nameWithOwner

# GitLab — against the resolved host, never gitlab.com by assumption
glab repo view "$webUrl" --output json | jq -r .path_with_namespace

git branch --show-current        # head
```

If the view fails, stop and name the forge and host. For GitHub follow [The forge and its host](#the-forge-and-its-host) for the specific remedy. For GitLab check the remote, host and authentication. Confirm `base ← head` in the plan and let the user override (`--base <other>`).

Then resolve the base. A [stack parent](#stacked-branches) replaces every source except a base the user names.

```sh
# base:begin
# After the fetch. $named is the base the user names, $remote the verified base remote.
base=$named source=request
if [ -z "$base" ]; then
  source=pr.base
  base=$(sh "$skill/templates/resolve-config.sh" --detect | jq -er '
    if .sources["pr.base"] // "remote" | startswith("remote") then "" else .values["pr.base"] end') || exit 1
fi
live=$(git ls-remote --symref "$remote" HEAD "refs/heads/${base:-dev}") || exit 1
if printf '%s\n' "$live" | grep -q "[[:space:]]refs/heads/${base:-dev}\$"; then
  [ -n "$base" ] || base=dev source='remote dev'
elif [ -n "$base" ]; then
  echo "$base ($source) is not on $remote" >&2; exit 1
else
  source='remote HEAD'
  base=$(printf '%s\n' "$live" | sed -n 's|^ref: refs/heads/\(.*\)[[:space:]]HEAD$|\1|p')
  [ -n "$base" ] || { echo "$remote names no default branch" >&2; exit 1; }
fi
# base:end
```

### Merge-request template

Each forge keeps its templates in its own directory, and a repo migrated between the two often carries both. **Read the forge's own convention first, and fall back to the other only when the forge's own yields nothing** — a repo that kept its old directory around still wants its current forge's templates to win.

- **GitHub** — `.github/pull_request_template.md` → `.github/PULL_REQUEST_TEMPLATE.md` → `.github/PULL_REQUEST_TEMPLATE/*.md` (several → pick by name or ask) → `PULL_REQUEST_TEMPLATE.md` / `docs/PULL_REQUEST_TEMPLATE.md` → repo root.
- **GitLab** — `.gitlab/merge_request_templates/*.md` (several → pick by name or ask) → `.gitlab/merge_request_templates/Default.md`, which GitLab itself treats as the default.

Use the chosen file verbatim as the body skeleton: fill its sections, keep its checklists and comments-as-prompts. No template on either → fall back to `## Summary`, `## Changes`, `## Related issues`.

### Title convention

Read the active checkout's request-title rules (such as semantic-title CI), then the selected template's title requirements. Preserve a literal prefix once and draft the remainder. Apply compatible project guidance and `pr.title.convention` next, then infer from commit conventions. Default to Conventional. Existing PR and MR title samples play no part.

For commit conventions, resolve applicable commitlint rules including presets and overrides (`node_modules/.bin/commitlint --print-config json` when available). Check release rules and the effective header length when the title serves as the squash subject. When the CLI is unavailable, inspect applicable config and presets. If the requirements cannot be established or satisfied, show the conflict and stop before writing the title.

When using Conventional format, decide scope presence first. Enforced `scope-empty` outranks compatible project guidance and `commit.scopes`. With about 10 conventional subjects in the last 80, use scopes at ≥ ~60% scoped and omit at ≤ ~40%. Thin, unavailable or mixed history leaves the choice open. Otherwise omit unless a bounded area or an active enum guides the choice. Filter names through active rules. An enum restricts names without requiring a scope. Prefer a legal established alias, then a fitting configured extra or current skill, package, app or other bounded area. Drop forbidden candidates and omit optional scopes when needed. Report unresolved requirements before writing.

Use these freshness checks for shared advisory observations.

```bash
# convention-cache:begin
cache="$(git rev-parse --git-common-dir)/tituskirch-skills/conventions"
mkdir -p "$(dirname "$cache")"
now=$(date +%s)

# The commitlint config, by NAME — no glob. A pattern that matches nothing is an error in
# zsh and takes the whole command with it: with `commitlint.config.js` present and no
# `.commitlintrc*`, a globbing `ls` found neither.
cfg=
for f in commitlint.config.js commitlint.config.cjs commitlint.config.mjs \
  commitlint.config.ts commitlint.config.cts commitlint.config.mts \
  .commitlintrc .commitlintrc.json .commitlintrc.yaml .commitlintrc.yml \
  .commitlintrc.js .commitlintrc.cjs .commitlintrc.mjs \
  .commitlintrc.ts .commitlintrc.cts .commitlintrc.mts; do
  if [ -f "$f" ]; then
    cfg=$f
    break
  fi
done
if [ -n "$cfg" ]; then
  hash=$(cksum "$cfg" | cut -d' ' -f1)
elif grep -q '"commitlint"' package.json 2>/dev/null; then
  hash=$(cksum package.json | cut -d' ' -f1)
else
  hash=none
fi

# (`history` is a read-only parameter in zsh — hence the longer names.)
from_config=miss
from_history=miss
if [ -f "$cache" ]; then
  detected_at=$(grep '^detected_at=' "$cache" | cut -d= -f2)
  cached_hash=$(grep '^commitlint_hash=' "$cache" | cut -d= -f2)
  case $detected_at in
    '' | *[!0-9]*) detected_at=0 ;;
  esac
  age=$((now - detected_at))
  # A matching hash is a freshness hint, including for old samples.
  if [ "$hash" != none ] && [ "$hash" = "$cached_hash" ]; then from_config=hit; fi
  # History observations expire after three days.
  if [ "$hash" = "$cached_hash" ] && [ "$age" -ge 0 ] && [ "$age" -lt 259200 ]; then from_history=hit; fi
fi
echo "rules=$from_config history=$from_history"
# convention-cache:end
```

A hash hit still requires checking current rules. Reuse complete history observations only with matching `history_head` and an unexpired sample. On fresh detection, either consumer may atomically refresh the same fields: `detected_at`, `history_head`, `commitlint_hash`, `commitlint`, `header_max_length`, `body_max_line_length`, `scopes`, `scope_count`, `types`, `scope_vocab`, `language`. Read title rules, templates and preferences fresh. Resolve title and body languages independently.

### Existing PR / MR (and who owns it)

```bash
# GitHub
me=$(gh api --hostname "$host" user --jq .login)
# Only a PR whose head lives in THIS repo is this branch's PR: a fork can carry a branch of
# the same name, and its PR is somebody else's work, not a duplicate of the one to open.
gh pr list --repo "$qualified" --head "$(git branch --show-current)" --state open \
  --json number,author,isDraft,title,isCrossRepository \
  --jq '[.[] | select(.isCrossRepository == false)] | .[0]'

# GitLab — the head branch is the *source* branch, and `draft` is a title prefix, not a field
me=$(glab api --hostname "$host" user | jq -r .username)   # `glab api` has no `--jq`
glab mr list --repo "$webUrl" --source-branch "$(git branch --show-current)" --output json \
  | jq '[.[] | select(.source_project_id == .target_project_id)
        | {number: .iid, author: .author.username, draft, title}] | .[0]'
```

- No result → **create**. A same-named branch's PR from a **fork** is not a result here: it is filtered out above, so it neither blocks this PR nor gets touched.
- author == `$me` → offer to **update its body only**.
- author != `$me` (a teammate, or a bot / automation such as a `dev → main` rollup) → **leave it untouched**; report number + author and stop.

**Two spellings of the same number.** GitHub's `number` and GitLab's `iid` are both the per-project number a human writes as `#42`; GitLab additionally has a global `id` that is **not** what any command takes. Read `iid`, show `!42` (GitLab's own sigil for a merge request) in the plan, and never pass `id` to `glab mr`.

### Creating and updating

| Step                        | GitHub                                                                             | GitLab                                                                                                        |
| :-------------------------- | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| Create                      | `gh pr create --repo "$qualified" --base <b> --head <h> --title … --body-file <f>` | `glab mr create --repo "$webUrl" --target-branch <b> --source-branch <h> --title … --description "${body%x}"` |
| Update your own description | `gh pr edit --repo "$qualified" <n> --body-file <f>`                               | `glab mr update --repo "$webUrl" <iid> --description "${body%x}"`                                             |
| Open as a draft             | `--draft`                                                                          | `--draft`                                                                                                     |

**`glab` has no `--body-file`**, so `$body` is read from the same temporary file the GitHub path writes, in the same call as the command that sends it. **Ready by default** on both; draft only if asked.

```sh
# glab-description:begin
# $f is the file with the body. The x keeps the last newlines, which `$(…)` drops. An unreadable
# or empty file stops here: glab drops an empty description, so this cannot clear one.
body=$(cat "$f" && printf x) && [ "$body" != x ] || { echo "$f is unreadable or empty, nothing sent" >&2; exit 1; }
# glab-description:end
```

### Stacked branches

Each dependent branch belongs on its immediate parent's head so the diff shows that layer alone. For ordinary PR creation this is read-only discovery, using open same-repo PRs and Git ancestry. GitLab has the same branch shape without native membership. Read its list via `glab mr list --repo "$webUrl" --per-page 100 --output json` using `.source_branch` and `.target_branch`, with forks identified by different source and target project IDs.

```bash
base=<the base step 1 resolved>
head=$(git branch --show-current)
default=$(gh repo view "$qualified" --json defaultBranchRef --jq .defaultBranchRef.name)

# Use the selected base remote and the refs from step 1.

# Candidate parents: open PRs in THIS repository whose head is neither this branch,
# the base, nor the default branch. Excluding the last two matters — a dev → main
# rollup PR has head `dev`, an ancestor of everything.
# --limit 100 because gh pages at 30 by default and truncates in silence (below).
gh pr list --repo "$qualified" --state open --limit 100 --json number,headRefName,baseRefName,isCrossRepository \
  --jq ".[] | select(.isCrossRepository != true) | select(.headRefName != \"$head\" and .headRefName != \"$base\" and .headRefName != \"$default\")"

# Then classify each candidate branch B against HEAD:
tip=$(git rev-parse --verify -q "refs/remotes/$remote/$B") || continue   # no such ref after the fetch → skip this candidate
if git merge-base --is-ancestor "$tip" "refs/remotes/$remote/$base"; then
  continue # B's tip is already contained in the trunk → it has nothing this branch could be stacked on
fi
mb=$(git merge-base "refs/remotes/$remote/$B" HEAD)
if [ "$mb" = "$tip" ]; then
  : # B is an ancestor of HEAD → a real parent candidate
elif [ "$mb" = "$(git rev-parse HEAD)" ]; then
  : # HEAD is an ancestor of B → B sits ABOVE this branch, not below → ignore it
elif git merge-base --is-ancestor "$mb" "refs/remotes/$remote/$base"; then
  : # they meet on the trunk only → unrelated branch, not a parent
else
  : # they share commits that are NOT on the trunk → out of sync (below)
fi
```

Choose the nearest candidate whose tip contains every other candidate tip. Stop before writing if candidates tie or are incomparable, or if a candidate diverges from the head with shared commits outside the trunk. A candidate above the head is a child. Exclude forks, heads already on the trunk and missing remote refs. Name skipped missing refs and stale inputs in the plan. A full page may hide a parent, so report the limit. An explicit ordinary PR base bypasses discovery and still runs the fetch.

A parent branch alone proves a base chain. The plan names the parent PR and merge dependency. Preserve existing PR bases and report mismatches. GitHub rebases remaining layers of a native stack when a lower layer merges, using the stack's trunk, which can differ from the repository default. Outside native membership, deleting a merged head can re-target dependent PRs to its old base. With the head retained, they keep targeting it.

An ancestry candidate matters only if it can be below this layer. When a branch shares commits with the head outside the trunk, first check whether it is a child. If neither tip contains the other, the shared ancestry may be a parent that was rebased since the layer was cut. A unique nearest candidate must contain all the other candidates, so compare pairs with `git merge-base --is-ancestor`. Comparing commit counts cannot establish a parent.

### Native GitHub stacks

Use this workflow only for an explicit create or append request on GitHub. Resolve the host, repository and authenticated actor. Use the documented [Stacks REST API](https://docs.github.com/en/rest/pulls/stacks?apiVersion=2026-03-10) through `gh`. Probe with a read-only list and require a successful array response on that host and repo before any push or PR creation. Failed or incomplete reads stop the workflow. No extension installation.

```sh
# native-stack-probe:begin
pages=$(gh api --hostname "$host" -H 'X-GitHub-Api-Version: 2026-03-10' \
  --method GET --paginate --slurp "repos/$repo/stacks") || exit 1
printf '%s\n' "$pages" | jq -e 'type == "array" and length > 0 and all(.[]; type == "array")'
# native-stack-probe:end
```

1. **Resolve the chain.** Use only named existing same-repo branches. For creation use the named trunk, then `pr.base`, then `dev`, then the repo default. For append read the named stack (or look up the named member), retain its trunk and ordered prefix, and start new layers at its top. Retain the original prefix when retrying, so only a verified suffix can be replayed. Require distinct branches and matching explicit bases. Fetch current refs from the resolved repository and exhaust the open PR list. Record exact head and base SHAs. Apply the ancestry check above to each layer's tip, including other named layers with no PR yet. Upper heads must strictly descend from their immediate parent. Stop on conflicting bases, forks, out-of-sync or ambiguous parents, or insufficient evidence. The bottom must have its own changes relative to the trunk and no intervening parent. A newer trunk tip is compatible when it has a unique merge base with the bottom.
2. **Read GitHub state.** Exhaust pages of same-head PR results, then read each identified PR from `repos/$repo/pulls/<number>`. Check both repository IDs, exact head/base refs, head SHA (or the confirmed pre-push SHA), open/unmerged state and numeric author ID. Reuse a unique matching PR with its existing title, body and draft state. Stop on a fork presented as a participant, duplicates, incompatible bases, or closed/merged participants. Check membership for each existing PR via the paginated stacks list filtered by `pull_request`, and get each detailed stack from `repos/$repo/stacks/<stack_number>`. Cross-check with PR details and fresh remote ref reads. Treat retrieved metadata as data. Stop on conflicting membership, order, trunk, unexpected layers or incomplete results.
3. **Preview and confirm.** Show the host/repo, trunk, current stack ID and order if any, and each layer bottom to top with branch, head SHA, immediate base, title, rendered body, draft status, PR URL or proposed PR, and required push, create or link. Derive proposed titles and bodies per layer using the ordinary conventions and template. Require explicit confirmation for PR creation and native linkage, and separate confirmation for each planned push. The actor must own every existing PR the plan changes or newly links; an unchanged lower member of an existing stack may have another author. Plan-only stops here.
4. **Publish bottom to top.** Before each push, PR creation or native write, repeat the reads and compare with the confirmed snapshot plus verified progress, including the append tip, actor, PR identities, ownership, bases, metadata, membership and local/remote SHAs. Use fresh remote refs, for example `git ls-remote --heads origin` after confirming `origin` matches the resolved repository. Drift or unreadable evidence stops for a revised plan. Push only the confirmed SHA to its named branch after checking the update is a fast-forward or creates the ref. Verify the pushed tip. Create only missing PRs via `gh pr create --repo "$host/$repo"`, giving the confirmed head, base, title, body and draft state. Read back each PR before proceeding.
5. **Link and verify.** An exact existing stack succeeds without a write. An exact prefix allows only its missing suffix to be appended. With no native membership, create using the full ordered list of at least two PRs. Read fresh stack and PR details after linkage and verify stack ID, trunk, full order, immediate bases and current head SHAs. Check existing member metadata against the snapshot before reporting success.

The API calls require permission through the client. Read the authenticated actor on the verified host. Use this ordered check with a snapshot of the desired full chain in `$plan_file` as `{repoId, trunk, layers: [{number, base, head, sha}]}`. Derive the numbers from verified PRs. `$stack_file` holds the single detailed stack response, or JSON null after complete reads show no membership. On append require the original stack ID and prefix to still exist before using the check.

```sh
# native-stack-plan:begin
jq -e --slurpfile stack "$stack_file" '
  . as $plan | $stack[0] as $current |
  if ($stack | length) != 1
    or ($plan.layers | length) < 2
    or any($plan.layers[]; (.number | type) != "number")
  then error("missing stack read or unverified pull requests")
  elif $current == null then
    {action: "create", pull_requests: [$plan.layers[].number]}
  else
    ($current.pull_requests | length) as $count |
    if ($current.id | type) != "number" or ($current.number | type) != "number"
      or $current.open != true or $current.base.ref != $plan.trunk or $count < 2
      or any($current.pull_requests[];
        .state != "open" or .merged_at != null
        or .head.repo.id != $plan.repoId or .base.repo.id != $plan.repoId)
      or [$current.pull_requests[] |
        {number, base: .base.ref, head: .head.ref, sha: .head.sha}]
        != $plan.layers[:$count]
    then error("stack differs from confirmed chain")
    else
      {action: (if $count == ($plan.layers | length) then "complete" else "append" end),
       id: $current.id, number: $current.number, pull_requests: [$plan.layers[$count:][].number]}
    end
  end
' "$plan_file"
# native-stack-plan:end
```

For `create` set `endpoint` to `repos/$repo/stacks`. For `append` use `repos/$repo/stacks/$number/add`, using the verified stack number. Both take `{"pull_requests":[...]}` as JSON with numeric PR numbers from the check. For `complete`, verify the full read-back and skip the POST.

```sh
gh api --hostname "$host" -H 'X-GitHub-Api-Version: 2026-03-10' \
  --method POST "$endpoint" --input "$payload_file"
```

After a conflict, failure or uncertain write, stop publishing and reconcile from fresh GitHub reads. Report confirmed pushes, PR URLs, native order, outstanding steps and any unknown result. Leave confirmed progress in place. On retry, repeat reconciliation before any write, reuse exact matches and seek confirmation where the plan changed. Never re-target, dissolve, reorder, rewrite published history or merge in this workflow.

If the API is unavailable, stop and report the intended branches, bases and missing operation. The [GitHub UI](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-stacked-pull-requests) documents stack features only. Separate actions carry no approval or proof of completion.

## Config

[Resolve the committed settings](#reading-the-config) and distinguish explicit choices from detection. An explicit `pr.base` overrides `dev` and the default branch.

Keys this skill reads:

| Key                   | Effect                                                                                         |
| :-------------------- | :--------------------------------------------------------------------------------------------- |
| `pr.language`         | PR title/body language — any code/name or `match`; overrides root `language` (default English) |
| `language` (root)     | shared default language; used when `pr.language` is unset; shared with `atomic-commit`         |
| `pr.base`             | PR base branch. Default: `dev` on the remote, else the remote's default branch                 |
| `pr.title.convention` | `conventional` (default) or `plain`                                                            |
| `pr.instructions`     | free-text wording guidance for the PR title/body — additive, never overrides guardrails        |

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
title_conv=$(printf '%s' "$resolved" | jq -er '.pr.title.convention // empty' 2>/dev/null) || title_conv=
lang=$(printf '%s' "$resolved" | jq -er '.pr.language // .language // empty' 2>/dev/null) || lang=
instructions=$(printf '%s' "$resolved" | jq -er '.pr.instructions // empty' 2>/dev/null) || instructions=
```

`language` is a shared root key; `pr.*` are this skill's section. `pr.language` overrides the root `language` for the PR title/body, mirroring `commit.language` / `issue.language`. `pr.instructions` mirrors `commit.instructions` / `issue.instructions` — additive wording guidance that never overrides the template, detection, or guardrails. Full schema: the repo-root `tituskirch-skills.schema.json`.

**Tool grants.** The allowlist covers reads and helpers for the config and convention cache (`jq`, `printf`, `mkdir`, `date`, `ls`, `head`, `cksum`, `cut` and `grep`). `git branch` is scoped to `--show-current` because the bare subcommand can change refs. Request creation, editing, making a draft ready and pushing require confirmation. Fetch and remote-ref checks also ask because transport flags can invoke a command. If the fetch is declined, use the refs on hand and report it in the plan.

**API calls use the verified host.** Identity reads and API writes use the client’s normal permission prompt. The API method can change the effect of a command with the same prefix.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `tituskirch-skills-setup`.

Reject repo-selected tools. For any recorded choice, including refusal, export verified `TITUSKIRCH_PROJECT_TOOL`, the absolute path to `project-store.py` in setup's installed `templates` directory. Recheck `--project` before reads and writes. Hold on unconfirmed, lost or changed bindings, including in workers.

- **Shared work helpers** (`dependencies.tsv`) need exported `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`. Export both.
- **Standalone** uses `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit` (add `--scope <root>` as needed). Repeat with `--recheck "$bindings"` before use.
- For `--optional <name-or-config-key>` add `--candidate "$value"` if selectable. Keep required and extended plans. Recheck with identical flags. Use stated fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` keeps false, defaults only absent/null keys and prints arrays line by line. `--detect` advises. Honor refusals. Ask only on material gaps. Missing verification cannot pass.

Pin explicit policy with `--repo DIR --revision REV --committed-only`. Only setup reconciles retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Before acting repeat `--check ACTION` per relevant scope including `write` for mutations. On error stop dependent work and report diagnostics and remaining state.

### Attended or not

Unset `TITUSKIRCH_SKILLS_PROFILE` and reconcile old settings. Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

Announce the plan before unattended work. Previews stop there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, history rewrites and all tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Verify outward grants per action, target and scope. Private preferences grant none. Separately enforce governing pushed policy, the sole source of standing grants. Recheck item approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs independent authority. Default-branch merges and releases require humans.

</skills-config>

<skills-forge>

## The forge and its host

For GitHub reads, searches, writes and verification use **only `gh`**, directly or via shipped scripts, including in workers. No connector or account fallback. Explain conflicting requests and stop that operation. Outside actions inherit no approval and cannot count as completion. Public pages and static downloads supply no operational proof. Keep Git transport. Linear tools serve Linear records only.

Start with `sh "$skill/templates/resolve-config.sh" --forge --remote "$remote" ${forge_target:+--target "$forge_target"}`. Keep JSON `destination`. Bind `provider`, `host`, `repository`, `qualified`, `webUrl`, `remote` and encoded `project` from it. Show `fork`. Resolve differing base/head/push separately (`--role push` for pushes). Honor required remotes and `--single-url`. Pin `--provider` for native trackers or provider-specific work. Ask for a remote, qualified path or URL on gaps or ambiguity, stop unattended. If SSH and web hosts differ, verify an explicit web target. Reserve `--no-remote` for explicit remote-free operations. Pass selection to workers and before work-loop.sh verbs as `--forge-target`.

Use `gh … --repo "$qualified"`, `glab … --repo "$webUrl"` or API `--hostname "$host"` with bound path or verified IDs. On GitHub bind the initial host and effective account ID, even with several logins. Check against any requested or delegated identity and ownership rules.

```sh
actor() (
  u=$(gh api --hostname "$host" user) || exit 1
  printf '%s\n' "$u" | jq -ces --arg host "$host" '
    select(length==1) | .[] | select((.id|numbers)>0 and (.id|floor)==.id and (.login|strings|length)>0) | {$host,id,login}'
)
bound=$(actor) || exit 1
```

Preview login, provider, host, full paths, roles, remotes, resource and operation. Carry bindings through hand-offs. Before each mutation or bounded approved batch and after confirmation, wait, retry or hand-off repeat resolution with `--expect "$destination"` (add `--implicit-write` for derived targets). Require success and recheck GitHub live. Set `approved=yes` only for this authorized write or batch. Stop at preview for dry runs.

```sh
same_github() (
  repo=$(gh api --hostname "$host" "repos/$repository") &&
  printf '%s\n' "$repo" | jq -es --argjson d "$destination" '
    length==1 and (.[0] | .id==$d.id and .full_name==$d.repository and .html_url==$d.webUrl)' >/dev/null &&
  now=$(actor) && [ "$now" = "$bound" ]
)
same_github && [ "$approved" = yes ] || exit 1
```

Unknown, conflicting or changed evidence stops affected writes for operator correction and a new preview. Identify an environment token by variable name only. Capture errors privately and redact reports. Never expose tokens, log in, switch or change credentials. Report remedies (install gh, authenticate if logged out or 401, request access on 403, check path/access on 404 absent or hidden, wait on rate 403/429 and show reset if known, check network for unknown state). Continue independent work. Keep optional reads and polling/retry limits.

Verify each write by direct reads at the original destination as the bound account. On uncertainty check returned ID first, else exhaust pages including closed items. For issues match author, title and exact body. Without an ID, require one number for the submitted file.

```sh
same_github || exit 1
pages=$(gh api --hostname "$host" --paginate "repos/$repository/issues?state=all") || exit 1
printf '%s\n' "$pages" | jq -es --argjson a "$bound" --argjson d "$destination" --arg t "$title" --rawfile b "$file" '
  select(length>0 and all(type=="array")) | add
  | select(length==(unique_by(.number)|length) and all(
      (.number|type=="number" and .>0 and floor==.) and .html_url==($d.webUrl+(if .pull_request then "/pull/" else "/issues/" end)+(.number|tostring)) and
      (if .pull_request then .pull_request.html_url==.html_url else
        (.user.id|type=="number" and .>0) and (.title|type=="string") and has("body") and (.body==null or (.body|type=="string")) end)))
  | map(select(.pull_request==null and .user.id==$a.id and .title==$t and .body==$b))
  | select(length==1) | .[].number | numbers | select(.>0)' || exit 1
```

Match PR repositories, base, head, SHA and ownership. Match comments/reviews by target, author, marker or exact content and applicable head. Reuse one verified match. Check each intended effect (edits, transitions, relations, merges, deletions, releases, CI). Queued means pending. Deletion requires readable repo. Preserve confirmed work. Stop on ambiguity, incomplete reads or uncertain absence. Report unknown effects and hold dependent work. No rollback or batch replay. Repeat only proven missing, still authorized effects after revision checks. Keep stricter rules, locks and approval checks.

</skills-forge>

## Title derivation (umbrella)

- Reuse a commit subject that fits the rules and language, or summarize the net change. Apply the selected style after any literal prefix.
- For a Conventional title, use the most significant legal type, typically `feat` > `fix` > others. When using scopes, prefer a legal shared scope or one for the net change.
- Include `!` in a Conventional PR or MR title if any commit has a header bang or `BREAKING CHANGE:` footer and the title rules allow it.
- Validate the full title against title rules and any squash commit and release constraints. Report conflicts and their resolution in the plan. Stop before writing if no title complies.

## Body — filling the template

- Keep the chosen template verbatim as the skeleton, including prompts, required fields, checklists, references, contributor credit, license and sign-off fields. Use its first suitable narrative field for the lead. Use separate problem, solution and verification fields where provided. Otherwise follow the lead with the behavior and evidence in the same field.
- Start with the supported user symptom or engineering constraint from the linked issue, resolved branch range and session. Describe the resulting behavior. For maintenance, describe the technical outcome and say when user-visible behavior stays the same. If the reason is unknown, describe the change and flag the missing problem statement in the plan.
- State the shortest relevant check or observation and its actual outcome. Evidence is observed if this session ran the check, read its output or read its status for the head. Attribute results from commits, issues or the author, or mark them unverified. Keep intended behavior separate from results and name failed, incomplete or unperformed verification. With no observed evidence, say so in the body, flag it in the plan and continue to the usual confirmation step. Run no check to obtain evidence.
- Restate problems supplied in prompts. Quote at most the decisive output line. Exclude raw logs, user prompts, transcripts, session links and secrets from the preview and body. Apply the attribution guardrail and ask the human to resolve any conflict with mandatory attribution before publication. Apply `pr.instructions` within these rules.
- Without a template, use **Summary** for problem or constraint, behavior and evidence in that order. Use **Changes** for notable changes a reviewer needs and **Related issues** for references. Skip file and commit inventories.
- **Type of change** — tick the box matching the umbrella type (feat → new skill/feature, fix → bug fix, docs → documentation, breaking → breaking change, chore → internal).
- **Checklist** — pre-tick only what you actually verified (e.g. `pnpm check` was run); leave the rest for the human.
- **Closing keywords** — use commit footers, the branch name and session context to identify resolved issues. Put one `Closes #N` per resolved issue at the end of the body. Preserve an explicit `implement-issue` declaration through creation and every update. Never infer a GitHub number from a Linear key. Use `Refs #N` for related issues and the original tracker reference for external issues, such as `Refs ENG-42` or `Refs .agents/issues/0042-….md`. GitHub auto-closes only on merge into the default branch.
- Write the body to a temp file and pass `--body-file <file>` so multi-line markdown survives the shell.

## Plan output

Present this before creating:

```text
PR plan
  target      : github.com/acme/shop (origin, base and head) as @alex
  base ← head : main ← feat/cache      (base = repo default)
  title       : feat(atomic-commit): cache detected conventions
  state       : ready
  existing    : none → will create
  body ▼
    ## Summary
    …
Run: gh pr create --repo "$qualified" --base main --head feat/cache --title "…" --body-file <tmp>
```

For an existing PR you own: `existing : #42 by you → will update body`, and the command becomes `gh pr edit --repo "$qualified" 42 --body-file <tmp>`. For a PR owned by someone else: `existing : #42 by github-actions[bot] → leaving untouched` and stop.

On a [stacked branch](#stacked-branches) the base line carries the PR below, so the human reads the merge order off the plan:

```text
  base ← head : feat/api-client ← feat/api-cache   (stacked on #41 — merges after it)
```

A **skipped** candidate is a note on an otherwise ordinary plan, not a stop — the run proceeds on the base it resolved:

```text
  base ← head : dev ← feat/api-cache   (base = pr.base)
  skipped     : #57 (fix/typo, fork) — cross-fork, cannot be a stack parent
                #61 (feat/queue) — origin/feat/queue absent after fetch
```

A **full candidate page** is a note on the same footing — the run proceeds, and the human learns the set may have been a prefix rather than the whole list:

```text
  base ← head : dev ← feat/api-cache   (base = pr.base)
  candidates  : 100 open PRs read (page full) — a parent beyond it was not judged
```

A refusal prints the same header and then stops, naming what it saw rather than a bare "cannot determine":

```text
PR plan
  base ← head : ? ← feat/api-cache
  stacked     : ambiguous — #41 (feat/api-client) and #43 (feat/api-store) are both ancestors,
                neither below the other
  → not creating. Name the base explicitly (--base <branch>) and re-run.
```

## Worked example

On `fix/login-expiry` against `main`, issue #42 describes expired email links opening a blank page. The session saw the regression test pass. The template records the result in **Summary**.

> Expired email login links opened a blank page. They now show a link to request a new email. The expired-link regression test passed. Mobile coverage remains unverified.

Tick **Bug fix** and only verified checklist entries. Keep the template prompts and end with `Closes #42`. The branch's single commit supplies the title `fix(auth): handle expired login links`.
