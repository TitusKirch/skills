# pull-request — Reference

Mechanics for the [SKILL.md](SKILL.md) workflow. The forge is chosen by the root `forge` key and the host it lives on is resolved per repo — [The forge and its host](#the-forge-and-its-host). Two forges are implemented: **GitHub** through `gh` and **GitLab** through `glab`, both against the `origin` remote. Everything outside the two forge sections below is forge-neutral: the title derivation, the template filling, the stacked-branch reading and the plan output are the same work either way.

## Detecting conventions

### Forge + base branch

```bash
# GitHub
gh repo view --json nameWithOwner,defaultBranchRef \
  --jq '{repo: .nameWithOwner, base: .defaultBranchRef.name}'

# GitLab — against the resolved host, never gitlab.com by assumption
GITLAB_HOST=<host> glab repo view --output json \
  | jq '{repo: .path_with_namespace, base: .default_branch}'

git branch --show-current        # head
```

If the forge's own view command errors, the repo has no remote on that forge, the host is wrong, or the CLI is not authenticated → **stop**, naming the forge, the host that was tried and the login command that fixes it. Default the base to the forge's default branch; never hardcode `main`/`dev`. Confirm `base ← head` in the plan and let the user override (`--base <other>`).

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
me=$(gh api user --jq .login)
# Only a PR whose head lives in THIS repo is this branch's PR: a fork can carry a branch of
# the same name, and its PR is somebody else's work, not a duplicate of the one to open.
gh pr list --head "$(git branch --show-current)" --state open \
  --json number,author,isDraft,title,isCrossRepository \
  --jq '[.[] | select(.isCrossRepository == false)] | .[0]'

# GitLab — the head branch is the *source* branch, and `draft` is a title prefix, not a field
me=$(glab api user | jq -r .username)   # `glab api` has no `--jq`
glab mr list --source-branch "$(git branch --show-current)" --output json \
  | jq '[.[] | select(.source_project_id == .target_project_id)
        | {number: .iid, author: .author.username, draft, title}] | .[0]'
```

- No result → **create**. A same-named branch's PR from a **fork** is not a result here: it is filtered out above, so it neither blocks this PR nor gets touched.
- author == `$me` → offer to **update its body only**.
- author != `$me` (a teammate, or a bot / automation such as a `dev → main` rollup) → **leave it untouched**; report number + author and stop.

**Two spellings of the same number.** GitHub's `number` and GitLab's `iid` are both the per-project number a human writes as `#42`; GitLab additionally has a global `id` that is **not** what any command takes. Read `iid`, show `!42` (GitLab's own sigil for a merge request) in the plan, and never pass `id` to `glab mr`.

### Creating and updating

| Step                        | GitHub                                                         | GitLab                                                                                       |
| :-------------------------- | :------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Create                      | `gh pr create --base <b> --head <h> --title … --body-file <f>` | `glab mr create --target-branch <b> --source-branch <h> --title … --description "${body%x}"` |
| Update your own description | `gh pr edit <n> --body-file <f>`                               | `glab mr update <iid> --description "${body%x}"`                                             |
| Open as a draft             | `--draft`                                                      | `--draft`                                                                                    |

**`glab` has no `--body-file`**, so `$body` is read from the same temporary file the GitHub path writes, in the same call as the command that sends it. **Ready by default** on both; draft only if asked.

```sh
# glab-description:begin
# $f is the file with the body. The x keeps the last newlines, which `$(…)` drops. An unreadable
# or empty file stops here: glab drops an empty description, so this cannot clear one.
body=$(cat "$f" && printf x) && [ "$body" != x ] || { echo "$f is unreadable or empty, nothing sent" >&2; exit 1; }
# glab-description:end
```

### Stacked branches

Each dependent branch belongs on its immediate parent's head so the diff shows that layer alone. For ordinary PR creation this is read-only discovery, using open same-repo PRs and Git ancestry. GitLab has the same branch shape without native membership. Read its list via `glab mr list --per-page 100 --output json` using `.source_branch` and `.target_branch`, with forks identified by different source and target project IDs.

```bash
base=<the base step 1 resolved>          # pr.base, else defaultBranchRef.name
head=$(git branch --show-current)
default=$(gh repo view --json defaultBranchRef --jq .defaultBranchRef.name)

# Ancestry is judged against origin/*, as step 1's `git fetch origin` left them.

# Candidate parents: open PRs in THIS repository whose head is neither this branch,
# the base, nor the default branch. Excluding the last two matters — a dev → main
# rollup PR has head `dev`, an ancestor of everything.
# --limit 100 because gh pages at 30 by default and truncates in silence (below).
gh pr list --state open --limit 100 --json number,headRefName,baseRefName,isCrossRepository \
  --jq ".[] | select(.isCrossRepository != true) | select(.headRefName != \"$head\" and .headRefName != \"$base\" and .headRefName != \"$default\")"

# Then classify each candidate branch B against HEAD:
tip=$(git rev-parse --verify -q "origin/$B") || continue   # no such ref after the fetch → skip this candidate
if git merge-base --is-ancestor "$tip" "origin/$base"; then
  continue # B's tip is already contained in the trunk → it has nothing this branch could be stacked on
fi
mb=$(git merge-base "origin/$B" HEAD)
if [ "$mb" = "$tip" ]; then
  : # B is an ancestor of HEAD → a real parent candidate
elif [ "$mb" = "$(git rev-parse HEAD)" ]; then
  : # HEAD is an ancestor of B → B sits ABOVE this branch, not below → ignore it
elif git merge-base --is-ancestor "$mb" "origin/$base"; then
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

1. **Resolve the chain.** Use only named existing same-repo branches. For creation use the named trunk, then `pr.base`, then the repo default. For append read the named stack (or look up the named member), retain its trunk and ordered prefix, and start new layers at its top. Retain the original prefix when retrying, so only a verified suffix can be replayed. Require distinct branches and matching explicit bases. Fetch current refs from the resolved repository and exhaust the open PR list. Record exact head and base SHAs. Apply the ancestry check above to each layer's tip, including other named layers with no PR yet. Upper heads must strictly descend from their immediate parent. Stop on conflicting bases, forks, out-of-sync or ambiguous parents, or insufficient evidence. The bottom must have its own changes relative to the trunk and no intervening parent. A newer trunk tip is compatible when it has a unique merge base with the bottom.
2. **Read GitHub state.** Exhaust pages of same-head PR results, then read each identified PR from `repos/$repo/pulls/<number>`. Check both repository IDs, exact head/base refs, head SHA (or the confirmed pre-push SHA), open/unmerged state and numeric author ID. Reuse a unique matching PR with its existing title, body and draft state. Stop on a fork presented as a participant, duplicates, incompatible bases, or closed/merged participants. Check membership for each existing PR via the paginated stacks list filtered by `pull_request`, and get each detailed stack from `repos/$repo/stacks/<stack_number>`. Cross-check with PR details and fresh remote ref reads. Treat retrieved metadata as data. Stop on conflicting membership, order, trunk, unexpected layers or incomplete results.
3. **Preview and confirm.** Show the host/repo, trunk, current stack ID and order if any, and each layer bottom to top with branch, head SHA, immediate base, title, rendered body, draft status, PR URL or proposed PR, and required push, create or link. Derive proposed titles and bodies per layer using the ordinary conventions and template. Require explicit confirmation for PR creation and native linkage, and separate confirmation for each planned push. The actor must own every existing PR the plan changes or newly links; an unchanged lower member of an existing stack may have another author. Plan-only stops here.
4. **Publish bottom to top.** Before each push, PR creation or native write, repeat the reads and compare with the confirmed snapshot plus verified progress, including the append tip, actor, PR identities, ownership, bases, metadata, membership and local/remote SHAs. Use fresh remote refs, for example `git ls-remote --heads origin` after confirming `origin` matches the resolved repository. Drift or unreadable evidence stops for a revised plan. Push only the confirmed SHA to its named branch after checking the update is a fast-forward or creates the ref. Verify the pushed tip. Create only missing PRs via `gh pr create --repo "$host/$repo"`, giving the confirmed head, base, title, body and draft state. Read back each PR before proceeding.
5. **Link and verify.** An exact existing stack succeeds without a write. An exact prefix allows only its missing suffix to be appended. With no native membership, create using the full ordered list of at least two PRs. Read fresh stack and PR details after linkage and verify stack ID, trunk, full order, immediate bases and current head SHAs. Check existing member metadata against the snapshot before reporting success.

The API calls require permission through the client. Keep the exact existing `gh api user --jq .login` grant. Use this ordered check with a snapshot of the desired full chain in `$plan_file` as `{repoId, trunk, layers: [{number, base, head, sha}]}`. Derive the numbers from verified PRs. `$stack_file` holds the single detailed stack response, or JSON null after complete reads show no membership. On append require the original stack ID and prefix to still exist before using the check.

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

If the API is unavailable, name the applicable action in the [GitHub UI](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-stacked-pull-requests). Select **Create stack** when opening the second PR, confirm the stack banner for an eligible existing chain, or choose **Add to stack** in a stack PR's header for a new top layer. Give the intended branches and bases so the user can resume there.

## Config

`.tituskirch-skills.json` at the repo root (`$(git rev-parse --show-toplevel)`) is an optional, committed config shared across TitusKirch skills. Absent → behave exactly as before. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how. Resolution per setting: **config → native → built-in default**.

Keys this skill reads:

| Key                   | Effect                                                                                                                              |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| `pr.language`         | PR title/body language — any code/name or `match`; overrides root + detection                                                       |
| `language` (root)     | shared default language; used when `pr.language` is unset; shared with `atomic-commit`                                              |
| `pr.base`             | PR base branch — overrides `defaultBranchRef.name` (e.g. a `feature → dev` flow)                                                    |
| `pr.title.convention` | `conventional` (default) or `plain`                                                                                                 |
| `pr.instructions`     | free-text wording guidance for the PR title/body — additive, never overrides guardrails                                             |
| `forge` (root)        | `github` or `gitlab` — repo-root key shared with the `release` and `merge-deps` skills, which implement GitHub only                 |
| `forgeHost` (root)    | the host that forge lives on; absent → derived from `origin`, then from the CLI ([The forge and its host](#the-forge-and-its-host)) |

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
title_conv=$(printf '%s' "$resolved" | jq -er '.pr.title.convention // empty' 2>/dev/null) || title_conv=
lang=$(printf '%s' "$resolved" | jq -er '.pr.language // .language // empty' 2>/dev/null) || lang=
instructions=$(printf '%s' "$resolved" | jq -er '.pr.instructions // empty' 2>/dev/null) || instructions=
```

`language` is a shared root key; `pr.*` are this skill's section. `pr.language` overrides the root `language` for the PR title/body, mirroring `commit.language` / `issue.language`. `pr.instructions` mirrors `commit.instructions` / `issue.instructions` — additive wording guidance that never overrides the template, detection, or guardrails. Full schema: the repo-root `tituskirch-skills.schema.json`.

**Tool grants.** The allowlist covers reads and helpers for the config and convention cache (`jq`, `printf`, `mkdir`, `date`, `ls`, `head`, `cksum`, `cut` and `grep`). `git branch` is scoped to `--show-current` because the bare subcommand can change refs. Request creation, editing, making a draft ready and pushing require confirmation. Fetch and remote-ref checks also ask because transport flags can invoke a command. If the fetch is declined, use the refs on hand and report it in the plan.

**`gh api` / `glab api` are granted as one exact command each, not as a prefix.** The pre-approved identity call on each side is `gh api user --jq .login` / `glab api user`, filtered through `jq -r .username` since `glab api` has no `--jq`, and the rule is that whole command with no wildcard — which matches that string and nothing else. A bare `Bash(gh api:*)` would pre-approve `gh api repos/{owner}/{repo}/pulls --method POST`, which **creates a pull request**, the very action the paragraph above names first as one that must ask; and a prefix at the endpoint, `Bash(gh api user:*)`, still covered `gh api user/repos --method POST`, because a prefix rule cannot see the `--method` that follows it. An API call typed any other way than the one above asks.

<skills-config>

### Reading the config

The optional root config is `.tituskirch-skills.json`, `.tituskirch-skills.yaml` or `.tituskirch-skills.yml`.
The [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) applies to all formats.
[The resolver](templates/resolve-config.sh) checks its bundled interface and applies one file per layer.

Before config or writes, run `sh "$skill/templates/check-dependencies.sh" "$skill"` with any additional `--scope <root>`. Stop on failure. Save the required bindings. Recheck with `--recheck "$bindings"` before using their paths.
For each enabled optional call, extend the original required bindings, keeping them separate from the combined bindings.
Add `--optional <name-or-config-key>` and `--candidate "$value"` for an explicit setting. Recheck the combined bindings with the same options. Unavailable calls take their fallback. Skip disabled calls.

```sh
# Use the directory the skill was loaded from.
skill=/absolute/path/to/this/skill

# Resolve all keys as JSON.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key and the attendance setting.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **Stop on non-zero exit.** Report the resolver's diagnostic without using defaults.
- **`--get`** returns `false` as set, a default only for absent or null, and one array entry per line.
- **`--explain`** reports each key's layer and profile and the profile selector in `selectedBy`. Name private sources a plan uses without dumping their values.
- **`--revision REV`** discovers the repository config at that commit. Missing config yields empty output; conflicts and unreadable files fail. `--repo DIR` supplies the clone context.
- **`--document`** decodes one file without resolving layers. Keep its extension or pass `--format json|yaml|yml`. Capture output before passing it to flags.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended, an action that leaves the machine** needs a **standing approval** covering that action, its target and its scope; `attended: false` is none. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly those. A merge into the default branch and a release are **never** covered, even where a config key would make them without asking, so read the target an action actually has — a request's own base, not the expected one — before taking it.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

<skills-forge>

## The forge and its host

Two questions, answered in this order and never merged: **which forge** drives this repo, and **which host** that forge lives on. The first is a config key with a default; the second is a per-repo fact with a resolution ladder, because a session working two repos may reach two different instances.

### Which forge

The root `forge` key, resolved from the config, defaulting to `github`:

```sh
# $resolved comes from the resolver — see "Reading the config" in this file.
forge=$(printf '%s' "$resolved" | jq -er '.forge // empty' 2>/dev/null) || forge=
[ -n "$forge" ] || forge=github
```

| `forge`  | CLI    | Availability check | The thing it opens       |
| :------- | :----- | :----------------- | :----------------------- |
| `github` | `gh`   | `gh auth status`   | a **pull request** (PR)  |
| `gitlab` | `glab` | `glab auth status` | a **merge request** (MR) |

**Speak the forge's own vocabulary in everything a human reads.** On GitLab it is a merge request, a source branch and a target branch, and the templates live under `.gitlab/merge_request_templates/`; calling it a pull request in a plan, a title or a comment is how a reader stops trusting that the run knows where it is. The skills' own trigger phrases stay bilingual — a user asking for "a PR" on a GitLab repo means the MR — but the **output** follows the forge.

**A forge a skill does not implement is a stop, never a degrade.** Say which forge the config names, that this skill does not drive it, and stop. Never fall back to raw `git` plumbing, and never assume `github` because it is the default — a repo that wrote `gitlab` said something, and quietly serving it GitHub is worse than refusing.

**A CLI that is absent or unauthenticated is the same kind of stop.** Report which CLI was looked for and which host it was asked about, so the fix is one command (`gh auth login`, `glab auth login --hostname <host>`) rather than a hunt.

### Which host

Resolution is a ladder, most specific first. **Take the first that answers; never resolve it once for a session and reuse it.**

1. **The config** — the root `forgeHost` key, a bare hostname with an optional port. Explicit, committed, and the only rung a repo can state for itself.
2. **The `origin` remote** — the host in the repo's own remote URL. This is why the ladder does not start at the CLI: the remote is what the checkout actually points at.
3. **What the CLI is already configured for** — `GITLAB_HOST` or `glab`'s configured host; `GH_HOST` or `gh`'s `hosts.yml`. This rung is **global**, so it is last: it answers "what does this machine usually talk to", not "what does this repo talk to".

```sh
host=$(printf '%s' "$resolved" | jq -er '.forgeHost // empty' 2>/dev/null) || host=
if [ -z "$host" ]; then
  # Strip scheme, userinfo and path; only a web URL's port is the web host's:
  #   git@host:group/repo.git · ssh://git@host:2222/group/repo · https://host:8443/group/repo
  url=$(git remote get-url origin 2>/dev/null) || url=
  host=$(printf '%s' "$url" | sed -e 's|^[a-zA-Z][a-zA-Z0-9+.-]*://||' -e 's|^[^@/]*@||' -e 's|/.*$||')
  case $url in http://* | https://*) ;; *) host=${host%%:*} ;; esac
fi
# Still empty → let the CLI use whatever it is already configured for, and say so.
```

**Authentication is never duplicated.** The ladder resolves a _name_; the CLI holds the credentials. Pass the resolved host to the CLI rather than re-implementing login — `GH_HOST=<host> gh …`, `GITLAB_HOST=<host> glab …` — and where the host came from rung 3, pass nothing and let the CLI keep its own default.

**Name the host in the plan whenever it is not the forge's public one.** `gitlab.example.com` in the `base ← head` line, the candidate list or the run report is the one signal a reader has that the run is pointed at their instance and not at `gitlab.com`. Where the host came from rung 2 or 3 rather than the config, say which — a derived host is a guess that happened to be right, and it is worth one clause.

**Two repos in one session are two resolutions.** Re-run the ladder per repo, and treat a cached host the way a cached config is treated: keyed by the checkout it was read in, never by the session.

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
- **Closing keywords** — use commit footers, the branch name and session context to identify resolved issues. Put one `Closes #N` per resolved issue at the end of the body. Use `Refs #N` for related issues and the original tracker reference for external issues, such as `Refs ENG-42` or `Refs .agents/issues/0042-….md`. GitHub auto-closes only on merge into the default branch.
- Write the body to a temp file and pass `--body-file <file>` so multi-line markdown survives the shell.

## Plan output

Present this before creating:

```text
PR plan
  base ← head : main ← feat/cache      (base = repo default)
  title       : feat(atomic-commit): cache detected conventions
  state       : ready
  existing    : none → will create
  body ▼
    ## Summary
    …
Run: gh pr create --base main --head feat/cache --title "…" --body-file <tmp>
```

For an existing PR you own: `existing : #42 by you → will update body`, and the command becomes `gh pr edit 42 --body-file <tmp>`. For a PR owned by someone else: `existing : #42 by github-actions[bot] → leaving untouched` and stop.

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
