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
# Refreshes every branch. $named is the base the user names, $remote the verified base remote.
base=$named source=request
if [ -z "$base" ]; then
  source=pr.base
  base=$(sh "$skill/templates/resolve-config.sh" --detect | jq -er '
    if .sources["pr.base"] // "remote" | startswith("remote") then "" else .values["pr.base"] end') || exit 1
fi
got=0
tip=$(sh "$skill/templates/fetch-base.sh" "$remote" "$base" '*') || got=$?
if [ -z "$base" ]; then
  base=${tip#* } source='remote HEAD'
  [ "$base" != dev ] || source='remote dev'
fi
[ "$got" = 0 ] || { echo "not refreshed, base: ${base:-unknown}" >&2; exit "$got"; }
# base:end
```

### Merge-request template

A repo migrated between forges often keeps both directories. **Read the current forge's first, and the other's only when it yields nothing.**

- **GitHub** — `.github/pull_request_template.md` → `.github/PULL_REQUEST_TEMPLATE.md` → `.github/PULL_REQUEST_TEMPLATE/*.md` (list via `ls .github/PULL_REQUEST_TEMPLATE`, pick by name or ask) → `PULL_REQUEST_TEMPLATE.md` / `docs/PULL_REQUEST_TEMPLATE.md` → repo root.
- **GitLab** — `.gitlab/merge_request_templates/*.md` (several → pick by name or ask) → `.gitlab/merge_request_templates/Default.md`, which GitLab itself treats as the default.

### Title convention

Apply active title rules (including CI), then template requirements. Preserve literal prefixes once. Follow compatible guidance and `pr.title.convention`, then commit conventions. Default to Conventional. Ignore past PR/MR titles.

Resolve commitlint presets and overrides via `node_modules/.bin/commitlint --print-config json` or inspect them directly. For squash subjects check release rules and header length. Report unknown or conflicting requirements and stop before writing.

For Conventional titles, apply `scope-empty`, then compatible guidance and `commit.scopes`. With about 10 conventional subjects in the last 80, use scopes at ≥ ~60% scoped and omit at ≤ ~40%. Thin, unavailable or mixed history leaves this open. Otherwise omit unless a bounded area or enum guides choice. An enum limits names without requiring one. Prefer legal aliases, then configured extras or fitting skill, package or app names. Filter against active rules. Omit optional scopes if necessary.

At repo root pass `--refresh` as `$1` on request. Without Python 3.8+ or complete counts inspect `git log -200 --format=%s` (pipe to `head -80` for scope usage). Counts are advisory.

```bash
# convention-cache:begin
common=$(git rev-parse --git-common-dir) || exit 1
cache=$common/tituskirch-skills/conventions
mkdir -p "$(dirname "$cache")" || exit 1
hint=
for f in commitlint.config.js commitlint.config.cjs commitlint.config.mjs \
  commitlint.config.ts commitlint.config.cts commitlint.config.mts \
  .commitlintrc .commitlintrc.json .commitlintrc.yaml .commitlintrc.yml \
  .commitlintrc.js .commitlintrc.cjs .commitlintrc.mjs \
  .commitlintrc.ts .commitlintrc.cts .commitlintrc.mts package.json; do
  [ -f "$f" ] || continue
  if [ "$f" != package.json ] || grep -q '"commitlint"' "$f"; then
    hint=$(cksum < "$f" | cut -d' ' -f1)
  fi
  break
done
GIT_NO_LAZY_FETCH=1 python3 -I - "${1-}" "$cache" "$hint" "$(date +%s)" <<'PYTHON'
import os, sys, hashlib, json, re, subprocess as sp
from collections import Counter
from pathlib import Path
from tempfile import NamedTemporaryFile

def miss():
    print('rules=miss history=miss')
    sys.exit()

def git(*args):
    cmd = ['git', '-c', 'core.commitGraph=false', '-c', 'log.showSignature=false']
    try:
        return sp.check_output(cmd + list(args), encoding='utf8').splitlines()
    except (sp.CalledProcessError, UnicodeError):
        miss()

usage, window = 80, 200
source = ['--encoding=UTF-8', '--format=%H %s']
selection = ['-n', str(window), 'HEAD', '--']
pattern = r'^([a-z]+)(?:\(([^)]+)\))?(!?:)?'

def identity():
    return [git('rev-list', *selection), git('replace', '-l', '--format=long'),
            git('config', '--bool', '--default=true', 'core.useReplaceRefs'),
            os.getenv('GIT_NO_REPLACE_OBJECTS'), usage, selection, source, pattern, 1]

ids = identity()
if not ids[0]:
    miss()

_, mode, path, hint, now = sys.argv
cache = Path(path)

def snapshot(config, counts, when):
    tag = hashlib.sha256(json.dumps([ids, config, counts, when]).encode()).hexdigest()
    return json.dumps([config, tag, counts, when]).encode()

old = hit = None
if mode != '--refresh':
    try:
        raw = cache.read_bytes()
        old, _, data, when = json.loads(raw)
        hit = (raw == snapshot(old, data, when) and isinstance(data, dict)
               and data.keys() == {'scoped', 'total', 'types', 'scopes'}
               and 0 <= data['scoped'] <= data['total'] <= min(usage, len(ids[0])))
    except (OSError, ValueError, TypeError, RecursionError):
        pass
if not hit:
    lines = git('log', *source, *selection)
    if [s.partition(' ')[0] if ' ' in s else '' for s in lines] != ids[0]:
        miss()
    rows = [re.match(pattern, s.partition(' ')[2]) for s in lines]
    conventional = [m for m in rows[:usage] if m and m[3]]
    data = dict(scoped=sum(bool(m[2]) for m in conventional), total=len(conventional),
                types=Counter(m[1] for m in rows if m),
                scopes=Counter(m[2] for m in rows if m and m[2]))
    with NamedTemporaryFile(dir=cache.parent, delete=False) as f:
        f.write(snapshot(hint, data, now))
    temp = Path(f.name)
    try:
        if ids != identity():
            miss()
        temp.replace(cache)
    finally:
        temp.unlink(missing_ok=True)
elif ids != identity():
    miss()
print('rules=hit' if hint and hint == old else 'rules=miss', 'history=hit' if hit else 'history=miss')
print(json.dumps(data))
PYTHON
# convention-cache:end
```

`rules=hit` is a hint. Recheck templates, preferences, changed paths, effective rules and release constraints. Version policy changes in `identity`. Resolve title and body languages independently.

### Existing PR / MR (and who owns it)

A push changes **every** open request from that branch, whatever its base. List them in the base and push repositories and, for a fork, its parent. `$push` is the verified push repository (GitHub `owner/name`, GitLab numeric project ID), `$head` the branch pushed there.

```bash
# GitHub
me=$(gh api --hostname "$host" user --jq .login)
# github-requests:begin
gh pr list --repo "$qualified" --head "$head" --state open --limit 100 \
  --json number,author,isDraft,title,baseRefName,headRepository,headRepositoryOwner |
  jq -cs --arg push "$push" '(.[0] // error("no list"))
    | if length > 99 then error("list may be cut off") else . end
    | map(select("\(.headRepositoryOwner.login)/\(.headRepository.name)" == $push)
        | {number, author: .author.login, draft: .isDraft, title, base: .baseRefName})'
# github-requests:end

# GitLab
me=$(glab api --hostname "$host" user | jq -r .username)   # `glab api` has no `--jq`
# gitlab-requests:begin
glab mr list --repo "$webUrl" --source-branch "$head" --per-page 100 --output json |
  jq -cs --arg push "$push" '(.[0] // error("no list"))
    | if length > 99 then error("list may be cut off") else . end
    | map(select("\(.source_project_id)" == $push)
        | {number: .iid, author: .author.username, draft, title, base: .target_branch})'
# gitlab-requests:end
```

- **None** → create. A same-named branch in an unrelated fork drops out.
- **Any by someone other than `$me`, several, or a failed lookup** → stop before any push.
- **One of yours** → update it. If its base or repository differs from the plan, that is a real difference ([step 5](SKILL.md)). Once confirmed, keep its base and redo step 2 against it.

On GitLab `number` is the `iid`, shown as `!42`.

### Creating and updating

Apply [the forge rules](#the-forge-and-its-host) per operation. Count a route as available only if permitted and verified for this host, actor, checkout, target and source IDs (including forks), immediate base, head ref, full SHA, draft state and exact reviewed title and rendered body. Pass all template bytes, user edits and closing lines directly. Never redraft. Disable automatic stack joining even for individual stack layers. Implicit effects need the same authority and privacy checks as separate writes. A combined push/create requires both grants, the exact source checkout and a needed fast-forward or new branch. Otherwise consider create-only or the supported CLI. Stop on uncertainty or denial.

Before each write repeat destination, actor, local and remote ref checks and [complete ownership lookup](#existing-pr--mr-and-who-owns-it). Verify IDs from details, including the source behind a fork name. Stop on automation, another owner, multiple matches or incomplete reads. Compare live metadata with the preview. On concurrent edits preserve them and replan. Push once and verify the remote tip. A rejected push stops publication.

For each approved request or layer, set capability flags and `existing` (snapshot or null). `read` repeats these checks, reading a given URL first, then all affected open requests. Include closed requests on **all** pages for recovery without an ID. Fail on missing evidence. Normalize create errors with any known URL and denials as `PERMISSION_DENIED`. The final argument disables stack joining. Check raced results identically. Replan mismatches under owned update rules.

```js
// publish:begin
function publish(p, h) {
  const {
    repo,
    source,
    base,
    head,
    sha,
    title,
    body,
    draft,
    existing,
    thread
  } = p;
  const fields = { repo, source, base, head, sha, title, body, draft };
  function check(tip, expected, url, recover = false) {
    const live = h.read(url, recover);
    const rows = live.pages
      .flat()
      .filter((x) => x.source === source && x.head === head);
    const [pr] = rows;
    if (
      !live.pages.length ||
      live.local !== sha ||
      live.tip !== tip ||
      rows.length !== (expected ? 1 : 0) ||
      (pr &&
        (!pr.url ||
          pr.open !== true ||
          pr.bot !== false ||
          pr.owner !== p.actor ||
          (url && pr.url !== url) ||
          Object.keys(expected).some((k) => pr[k] !== expected[k])))
    )
      throw Error('replan');
    return pr;
  }
  if (p.preview) return;
  const route =
    p.combined && p.tip !== sha
      ? 'combined'
      : p.native
        ? 'native'
        : p.cli
          ? 'cli'
          : null;
  if (!existing && !route) throw Error('no route');
  if (
    existing &&
    ['repo', 'source', 'head', 'base', 'draft', 'title'].some(
      (k) => existing[k] !== p[k]
    )
  )
    throw Error('replan');
  let url = existing?.url;
  let mayLink = true;
  check(p.tip, existing, url);
  if (p.tip !== sha && (existing || route !== 'combined')) {
    h.push(sha);
    check(sha, existing && { ...existing, sha }, url);
  }
  if (existing) {
    if (existing.body !== body) h.edit(url, body);
  } else {
    mayLink = !(p.autoLink ?? route === 'combined');
    try {
      url = h.create(route, fields, false);
    } catch (e) {
      url = e.url;
      if (e.code === 'PERMISSION_DENIED') mayLink = false;
    }
  }
  const pr = check(sha, fields, url, !url);
  if (thread) {
    let linked = h.linked(pr.url, thread);
    if (mayLink && linked === false) {
      check(sha, fields, pr.url);
      try {
        h.link(pr.url, thread);
      } catch {
        /* reconcile below */
      }
      linked = h.linked(pr.url, thread);
    }
    if (!linked) return { url: pr.url, pending: 'thread link' };
  }
  return pr.url;
}
// publish:end
```

Set `thread` only for required, supported and authorized links to the originating thread. Set `autoLink` from the chosen create operation (assumed for combined only). Link each verified URL once, including reuse and CLI. After denial or an implicit attempt, only read back. Report missing or unknown (`null`) links separately with the verified PR URL. Linking grants no visibility change, stack membership, monitoring, readiness or merge.

Follow [After an uncertain write](#after-an-uncertain-write) on failure. Preserve pushes and drafts. Report both SHAs on drift. Never recreate for a missing link, replay a stack or switch routes on ambiguity. Retry only proven missing effects with fresh approval and revision checks. Require independent review of the current head.

**CLI examples** (qualify a fork head with its owner on GitHub, verify source project on GitLab)

- Create: GitHub `gh pr create --repo "$qualified" --base <b> --head <h> --title … --body-file <f>`, GitLab `glab mr create --repo "$webUrl" --target-branch <b> --source-branch <h> --title … --description "${body%x}"`
- Update your own description: GitHub `gh pr edit --repo "$qualified" <n> --body-file <f>`, GitLab `glab mr update --repo "$webUrl" <iid> --description "${body%x}"`
- Open as a draft: `--draft` on both

**`glab` has no `--body-file`**, so `$body` is read from the same temporary file the GitHub path writes, in the same call as the command that sends it.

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

A diverged candidate may be a parent that was rebased since the layer was cut. Compare candidate pairs with `git merge-base --is-ancestor`, never by commit counts.

### Native GitHub stacks

Use this workflow only for an explicit create or append request on GitHub. Resolve the host, repository and authenticated actor. Use the documented [Stacks REST API](https://docs.github.com/en/rest/pulls/stacks?apiVersion=2026-03-10) under the forge rules. Probe with a read-only list and require a successful array response on that host and repo before any push or PR creation. Failed or incomplete reads stop the workflow. No extension installation.

```sh
# native-stack-probe:begin
pages=$(gh api --hostname "$host" -H 'X-GitHub-Api-Version: 2026-03-10' \
  --method GET --paginate --slurp "repos/$repo/stacks") || exit 1
printf '%s\n' "$pages" | jq -e 'type == "array" and length > 0 and all(.[]; type == "array")'
# native-stack-probe:end
```

1. **Chain.** Require distinct named same-repo branches. Resolve the named trunk or [base](#forge--base-branch). For append find the named stack or member, retaining trunk, ID and ordered prefix across retries. Start above its tip. Fetch refs, record full base and head SHAs and exhaust open PRs. Check ancestry including unpublished layers and all explicit bases. Require changes directly above trunk (unique merge base even if trunk advanced), then strict descent from each immediate parent. Stop on gaps, ambiguous or divergent parents and conflicting bases.
2. **Membership.** Exhaust same-head results. Read `repos/$repo/pulls/<number>` for both repo IDs, refs, head SHA (or confirmed pre-push tip), open/unmerged state and numeric author ID. Reject forks, duplicates and closed layers. For each PR paginate stacks filtered by `pull_request`, then read `repos/$repo/stacks/<stack_number>`. Cross-check trunk, order, membership, PR details and fresh remote refs. Stop on discrepancies or missing evidence.
3. **Preview.** Show trunk, stack ID and order plus the ordinary plan per layer bottom to top, including URLs, routes, thread links and stack writes. Preserve existing metadata. Require ownership except for unchanged lower members. Plan-only stops here. Confirm once for all effects unless already explicitly approved including stacking.
4. **Publish bottom to top.** Before each write repeat all reads against the preview plus verified progress, including append tip and local and remote SHAs. Replan on drift. Apply [Creating and updating](#creating-and-updating) to each new or changed layer. Verify each PR and account for thread association separately.
5. **Stack.** Skip exact membership, append only a missing suffix to an exact prefix or create with at least two ordered PRs. Reread stack and PRs. Verify ID, trunk, order, immediate bases, head SHAs and unchanged metadata.

Use verified PR numbers in `$plan_file` as `{repoId, trunk, layers: [{number, base, head, sha}]}`. Supply the single detailed stack response in `$stack_file` or JSON null for proven absence. Before append require the original ID and prefix.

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

On conflict, failure or uncertainty stop and reconcile before retry. Report verified pushes, PR URLs, order and remaining or unknown effects. Reconfirm changes. Never retarget, dissolve, reorder, rewrite history or merge. If the API is unavailable report intended branches, bases and the missing operation.

## Config

[Resolve the committed settings](#reading-the-config) and distinguish explicit choices from detection. An explicit `pr.base` overrides `dev` and the default branch.

Keys this skill reads:

- `pr.language`: PR title/body language — any code/name or `match`; overrides root `language` (default English)
- `language` (root): shared default language; used when `pr.language` is unset; shared with `atomic-commit`
- `pr.base`: PR base branch. Default: `dev` on the remote, else the remote's default branch
- `pr.title.convention`: `conventional` (default) or `plain`
- `pr.instructions`: free-text wording guidance for the PR title/body — additive, never overrides guardrails

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
title_conv=$(printf '%s' "$resolved" | jq -er '.pr.title.convention // empty' 2>/dev/null) || title_conv=
lang=$(printf '%s' "$resolved" | jq -er '.pr.language // .language // empty' 2>/dev/null) || lang=
instructions=$(printf '%s' "$resolved" | jq -er '.pr.instructions // empty' 2>/dev/null) || instructions=
```

`pr.instructions` never overrides the template or detection either. Full schema: the repo-root `tituskirch-skills.schema.json`.

**Tool grants.** Cache execution needs normal client permission. Only `git branch --show-current` is listed because bare `branch` can change refs. Push and request writes leave the machine. Fetch and remote checks may execute commands. Client prompts never replace [approval](SKILL.md).

**API calls use the verified host.** Identity reads and API writes use the client’s normal permission prompt. The API method can change the effect of a command with the same prefix.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads optional HEAD `.tituskirch-skills.{json,yaml,yml}` or confirmed private config. Reject repo tools. For recorded choices or refusals export `TITUSKIRCH_PROJECT_TOOL` (verified absolute installed setup `project-store.py`). Recheck `--project` before I/O. Hold missing, changed or unconfirmed bindings.

- **Shared work helpers** export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute roots by line), then set and export `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`.
- **Standalone** `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit`. Add needed `--scope DIR`. Before use add `--recheck "$bindings"`.
- Keep `--optional KEY` plans separate (`--candidate "$value"` for choices). Recheck same flags. Honor fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

Only missing/null keys default. Arrays print linewise. Pin `--repo DIR --revision REV --committed-only`. Only setup migrates (`--document`). `--detect` advises. `--explain` lists sources and holds. Honor refusals. Run `--check ACTION` per scope including `write` for mutations. On failure or gaps stop, report cause and state.

### Attended or not

Only if asked, pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and resumes. CI grants nothing. Unattended, announce plans. End previews. Allow only clear Git-restorable edits in scope, dependency-file updates and staging or committing named changes. Exclude foreign staged or shared work, ref deletion, destruction, rewrites and tracker writes. Report questions. Skip unapproved actions without queuing.

Check grants per action, scope and target. Standing grants require pushed policy. Personal grants never transfer. Recheck target and revision approval before push and handoff. Authorize escalation separately. Only humans merge to default or release.

</skills-config>

<skills-forge>

## The forge and its host

For GitHub PR creation and thread linking prefer authorized native tools under host rules. Use permitted `gh` for missing capabilities and all other GitHub operations, including worker reads and verification. Verify each route’s identity, permission and visibility. Never probe by writing, switch accounts or bypass denial. Outside actions inherit no approval and prove no completion. Public pages and static downloads supply no operational proof. Keep Git transport. Linear tools serve Linear records only.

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

Preview login, provider, host, full paths, roles, remotes, resource and operation. Carry bindings through hand-offs. Before each mutation or bounded approved batch and after each confirmation, wait, retry or hand-off resolve again with `--expect "$destination"` (add `--implicit-write` for derived targets). Require success and recheck GitHub live. Set `approved=yes` only for this authorized write or batch. Stop at preview for dry runs.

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

Verify each write by direct reads at the original destination as the bound account. Match PR repositories, base, head, SHA and ownership. Match comments/reviews by target, author, marker or exact content and applicable head. Check each intended effect (edits, transitions, relations, merges, deletions, releases, CI). Queued means pending. Deletion requires readable repo. Preserve confirmed work. Keep stricter rules, locks and approval checks. On any uncertain, missing or partly read effect follow [After an uncertain write](#after-an-uncertain-write) at once, also without a planned retry.

### After an uncertain write

Check the returned ID first, else exhaust pages including closed items. For issues match author, title and exact body. Without an ID, require one number for the submitted file.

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

Reuse one verified match. Stop on ambiguity, incomplete reads or uncertain absence. Report unknown effects and hold dependent work. No rollback or batch replay. Repeat only proven missing, still authorized effects after revision checks.

</skills-forge>

## Title derivation (umbrella)

- Reuse a commit subject that fits the rules and language, or summarize the net change. Apply the selected style after any literal prefix.
- For a Conventional title, use the most significant legal type, typically `feat` > `fix` > others. When using scopes, prefer a legal shared scope or one for the net change.
- Include `!` in a Conventional PR or MR title if any commit has a header bang or `BREAKING CHANGE:` footer and the title rules allow it.
- Validate the full title against title rules and any squash commit and release constraints. Report conflicts and their resolution in the plan. Stop before writing if no title complies.

## Body — filling the template

- Keep the chosen template verbatim as the skeleton, including prompts, required fields, checklists, references, contributor credit, license and sign-off fields. Use its first suitable narrative field for the lead. Use separate problem, solution and verification fields where provided. Otherwise follow the lead with the behavior and evidence in the same field.
- Start with the supported user symptom or engineering constraint from the linked issue, resolved branch range and session. Describe the resulting behavior. For maintenance, describe the technical outcome and say when user-visible behavior stays the same. If the reason is unknown, describe the change and flag the missing problem statement in the plan.
- State the shortest relevant check or observation and its actual outcome. Evidence is observed if this session ran the check, read its output or read its status for the head. Attribute results from commits, issues or the author, or mark them unverified. Keep intended behavior separate from results and name failed, incomplete or unperformed verification. With no observed evidence, say so in the body, flag it in the plan and continue. Run no check to obtain evidence.
- Restate problems supplied in prompts. Quote at most the decisive output line. Exclude raw logs, user prompts, transcripts, session links and secrets from the preview and body. Apply the attribution guardrail and ask the human to resolve any conflict with mandatory attribution before publication. Apply `pr.instructions` within these rules.
- Without a template, use **Summary** for problem or constraint, behavior and evidence in that order. Use **Changes** for notable changes a reviewer needs and **Related issues** for references. Skip file and commit inventories.
- **Type of change** — tick the box matching the umbrella type (feat → new skill/feature, fix → bug fix, docs → documentation, breaking → breaking change, chore → internal).
- **Checklist** — pre-tick only what you actually verified (e.g. `pnpm check` was run); leave the rest for the human.
- **Closing keywords** — use commit footers, the branch name and session context to identify resolved issues. Put one `Closes #N` per resolved issue at the end of the body. Preserve an explicit `implement-issue` declaration through creation and every update. Never infer a GitHub number from a Linear key. Use `Refs #N` for related issues and the original tracker reference for external issues, such as `Refs ENG-42` or `Refs .agents/issues/0042-….md`. GitHub auto-closes only on merge into the default branch.
- Preserve multiline Markdown exactly. For CLI calls use the file recipes above.

## Plan output

Present this before creating:

```text
PR plan
  target      : github.com/acme/shop (origin, base and head) as @alex
  base ← head : main ← feat/cache      (base = repo default)
  title       : feat(atomic-commit): cache detected conventions
  state       : ready
  existing    : none → will create
  route       : native combined push/create from current checkout (source = target ID 17)
  push        : origin feat/cache at 4f2a9c1b634cf47615943724997ab118ffedc203 (new branch)
  body ▼
    ## Summary
    …
  effects     : automatically link to this thread, stack joining disabled
```

For an owned request show its URL, proposed body update and any missing association. For a CLI route include the exact commands.

For a [stacked branch](#stacked-branches) show `feat/api-client ← feat/api-cache (merges after #41)`. Note skipped forks and missing refs. A full parent candidate page warrants a truncation warning. Keep the resolved base in these cases. On ambiguity show both candidate PRs, explain why neither wins and request an explicit base.

## Worked example

On `fix/login-expiry` against `main`, issue #42 describes expired email links opening a blank page. The session saw the regression test pass. The template records the result in **Summary**.

> Expired email login links opened a blank page. They now show a link to request a new email. The expired-link regression test passed. Mobile coverage remains unverified.

Tick **Bug fix** and only verified checklist entries. Keep the template prompts and end with `Closes #42`. The branch's single commit supplies the title `fix(auth): handle expired login links`.
