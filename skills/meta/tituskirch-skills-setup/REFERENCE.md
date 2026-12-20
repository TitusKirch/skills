# tituskirch-skills-setup — reference

Section-by-section setup detail, the profile rules, the reconcile sweeps and the feature offer. `SKILL.md` routes;
this is what each job actually does. The schema itself stays the single source of truth for keys,
types and defaults — nothing here restates it.

## Setup — config missing, or a section incomplete

Walk the sections; per section, propose from detection, ask only the **essentials**, and leave everything else an editable key. `false` for a whole section disables its skill outright.

**Forge and tracker choices.** Ask even when one option works. Offer reachable tools and name
each excluded choice with its reason.

- **`github` / `gitlab`** — confirm the remote's forge with `git remote get-url`. Check its hostname
  with `gh auth status --hostname <host>` or `glab auth status --hostname <host>`.
  Public-service logins do not cover enterprise or self-hosted remotes.
- **`linear`** — offer when a Linear MCP server answers `get_workspace` and team discovery.
  Show each responding workspace. Workspace selection happens within the Linear tracker choice.
- **`local`** — tracker for committed issue files under `issue.local.dir` (default
  `.agents/issues`). Always viable, including offline. The root `forge` still governs PRs.
- **`none`** — always offer it. Omit an unconfigured section for explicit use only, or write
  `false` to disable it. Prefer `false` when the required tooling is unavailable.

Root `forge` is shared by `pr`, `prune-branches`, `release` and `mergeDeps`. Release supports GitHub.
Report an unsupported forge rather than proposing a section it cannot serve. Set `forgeHost` only
for a non-public host. Use a bare hostname with optional port, including for GitHub Enterprise and
self-hosted GitLab.

Preference keys at the root include `forge`, `forgeHost`, `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grillWith`, `attended`, `launcher`, `agents`, `preview`, `links`, `trustedBots`, `trust` and `defaultProfile`. Propose `verify` from the repository's check command and `verifyRefs` only for Git history it needs. Offer `verifyTiers`, `launcher`, `agents` and `preview` only on request.

The legacy root records `featuresOffered` and `syncTemplate` follow the [records migration](#repository-records).

- **root `language`** — existing config / repo language → ask → default `en`.
- **`commit`** — omit unless recording message language or instructions.
- **`pr`** — `false`-or-omit; the forge comes from the root `forge` key (above). Propose `base` when the repo integrates onto a non-default branch (e.g. a `dev` branch exists).
- **`issue`** — ask for the intake tracker. For Linear, ask each reachable server for its
  workspace. Set `linear.workspace` to the chosen URL key when multiple servers answer or the
  user names a workspace other than the one connected. Offer the pin when the user works across
  workspaces. List the chosen server's teams and set `linear.team`. For `local`, write the
  tracker and a directory only if it differs from `.agents/issues`. Set languages
  and `labels.exclude` for labels never auto-applied.
- **`release`** — omit `stages` and `timeout` where defaults fit. Promotion defaults to `false`. Offer `auto` where automation opens the rollup PR, `create` where the skill would open it. Offer `release: false` where no release tool is configured.
- **`mergeDeps`** — only when the repo wants its Dependabot (GitHub) or Renovate (GitLab) queue worked. On GitLab, ask for the bot account: `gitlab.bot`, its `id` and `login`, is required there and never guessed. `merge` is the key worth asking about: it defaults to `false` (report-only), so a repo that wants merges **must say so** (`patch` / `grouped` / `all`) — the same opt-in shape as `release.promote`. Use root `verify` for the project gate. Omit the deprecated `mergeDeps.verify` from setup. `cap` defaults to 5.
- **`pruneBranches`** — only when the repo wants the built-in defaults changed. `age` defaults to 90 days and `protect` to empty, and the skill deletes nothing without a per-run confirmation, so there is no opt-in key to ask about — omit the section for most repos. Propose `protect` when the repo keeps long-lived branches the built-in set does not cover (a `release/*` it actually ships from, a `legacy-*` line); it **adds** to that set and can never shrink it.
- **`maintainRepo.schedule`** — offer `true` for default intervals or `false` to decline. Use `{ "<step>": { "days": <n> } }` for custom steps or intervals. Ordinary upkeep needs no schedule.
- **`links.chat`** — write the project's chat URL only where supplied. `sync-manifest-links` uses it for supported package metadata.
- **`docs`** — `false` opts out. Language inherits root. Set `docs.instructions` for an explicit wording preference. Write `render` only for a stated target. A multi-repo site can render the tree without any trace in this repo. Omission selects portable Markdown. Include the [documentation URL review](#documentation-url-review).
- **`work`** — configure only for a repo that runs the queue. Use the tracker and feedback rules below. Set `cap` (default 10), `branch` (default `worktree`) and lifecycle labels as needed. On `local` the schema needs no extra keys. Lifecycle config keys still name the file's `state` values, and label strings go unused. The labels `needs triage`, `ai: refining`, `ai: awaiting approval` and `ai: reviewing` are on where the tracker has them. Name missing labels for the human to create. Set a key only for a different spelling or `false`. On `local` these states are on only where configured. Leave `reviewing` off there.
  - **Linear workflow state.** Offer `linear.states` using real team states. With no map the queue moves labels only. Use a pre-release state such as Ready for release for `accepted` and include it in `statuses` so a human can hand the issue back by relabelling it. Map terminal `done` only if a writer uses it: Linear's integration when `pr.base` is the default branch, or the repo’s release skill. Otherwise leave it unmapped.
  - **Linear automation.** Mapped states are best-effort writes. Linear's GitHub integration writes the same field on PR events regardless of labels. Turn that automation off and keep `statuses` wide enough for all legitimate eligible states, including human moves. Extend it to cover automation states only with a real approval label. With `labels.approved: false`, silence the automation or restore a positive label gate. Unmapping `linear.states` leaves selection by `statuses` in force.

- **`trust`** — omit it for most repos: `trust.refine` and `trust.test` both default to `authority`, the author-authority rule as written. Propose `"manual"` for `refine` only when the user wants every issue, the maintainers' own included, to wait for an explicit adoption before refinement, and for `test` only when every pull request's head, the maintainers' own included, should wait for an approval naming its SHA before `review-external-pr` runs its checks. It can only tighten — there is no value that lets an author below the authority rule through — and it is never written into a profile, which the schema refuses.
- **`triageInbox`** — only when the repo wants new issues triaged. `comment` is the key worth asking about: it defaults to `false` (assess and report only), so a repo that wants the assessment posted on its issues **must say so** — the same opt-in shape as `mergeDeps.merge`. `cap` defaults to 10 — omit it unless overriding.
- **`superviseRepo`** — only when the repo wants something other than the defaults: `refine`, `implement`, `review` and `maintain` are all `true`, so write one only to switch that part off. `closeAccepted` is the key worth asking about: it defaults to `false` (accepted issues stay open), and `true` is the repo's standing approval for closing the issues a supervised run accepted.
- **`attended`** — never written to the base config. It defaults to `true`, and the base is what a local session reads, so `false` there would tell an attended human's skills that nobody is listening. It belongs in the profile an unattended runner selects — the next bullet — or in the repo-local file of a machine that only ever runs unattended ([Layers](#layers--committed-global-repo-local)).
- **`profiles`** — never propose one during setup. A profile answers "this context wants different values", which a fresh repo has no evidence for; write one only when the user names the context and what should differ in it. **The one exception is an offer, not a proposal:** the documented [`unattended` profile](#the-unattended-profile), offered when the repo runs a work loop (a `work` section other than `false`) or the user names an unattended runner, and no profile already sets `attended: false`. A declined offer writes nothing.

**Features close the setup.** After the sections, every applicable feature in the catalogue is offered with yes, no or not now ([Features](#features--offer-what-the-repo-has-not-decided)); the section bullets above say how to propose a feature's value where a yes needs one (`release.promote`, `mergeDeps.merge`, `maintainRepo.schedule`, the two labels).

**Fast-path** — after detection, ask only about non-default choices that still need an answer.

### Tracker and feedback destinations

Use this review in the setup and reconcile plans before confirmation, and in the read-only check.
Use the proposed effective values for a plan and the current resolved values for check. Cover the
base and each profile that changes a destination or fallback. Reuse forge host resolution and the
capability checks above. Show these independently:

- **Code host** — resolved forge and hostname. A forge-native tracker must match the code forge and
  instance. Linear and local are independent choices.
- **Intake and queue** — ask once for `issue.tracker`. An enabled queue inherits it. Write
  `work.tracker` only for an explicitly different queue tracker or an enabled queue with `issue`
  absent or `false`. Never propose that override from detection. Report a saved override as such,
  flag an override equal to the intake tracker in reconcile and check, and preserve it. Show disabled
  sections and missing choices explicitly.
- **Lifecycle** — the effective queue tracker owns the source issue, approvals and state. Resolve
  workspace, team and local directory from `work` with `issue` fallback. For any effective Linear
  queue, check the selected workspace (required where several answer), team, `work.linear.statuses`
  and `work.labels.repo`, including inherited Linear. Report missing values even where schema
  validation passes. The local issue file remains authoritative for lifecycle and verdict history.
- **Feedback** — show `work.feedback` as set or derived from `work.branch` (`pr` for `worktree`,
  `issue` for `branch:<name>`). Write it only for an explicit choice different from the derived
  mode. For `issue`, name the queue tracker's comment surface or local file. For `pr`, name the
  forge's bound PR/MR and show the conditional issue fallback if its absence is confirmed. Name
  the plain comment fallback for a refused formal review on the same thread. Flag explicit `pr`
  on a shared branch as incompatible and show its issue fallback. The Linear worktree recipe
  requires GitHub for its bound pull request, including when feedback goes to the issue.

Show unsupported combinations and unavailable destinations with the reason. Probe the actual
configured host, repository or tracker scope with read-only tooling. If PR/MR access fails, show
that destination as unavailable. Only confirmed absence permits its issue fallback. Leave affected
writes pending until the selection is viable, preserving existing config. A profile that changes
feedback changes future writes only. Earlier verdicts stay on both threads and are still read once.

## Profiles — one config, several execution contexts

`profiles` holds named overlays, each a **partial** config deep-merged onto the base when selected. It exists for the case where the same repo wants different behaviour depending on who is running: a remote runner that should open pull requests where a local session commits straight onto the integration branch.

```json
{
  "work": { "branch": "branch:dev" },
  "profiles": {
    "ci": { "work": { "branch": "worktree" }, "release": false }
  }
}
```

Four rules govern what may go in one:

- **Write only the delta.** The overlay merges recursively, so a profile changing `work.branch` inherits other `work` keys. Repeating base values pins them.
- **A fragment need not be valid alone, but the merged result must be.** The schema references section _shapes_ inside `profiles` — no required keys, no cross-key rules — precisely so `{"tracker": "linear"}` is writable. The constraints still apply to what the merge produces, so check the merged config, never the fragment.
- **Arrays and scalars replace; they do not merge.** A profile setting `commit.scopeVocab` replaces the whole list. Where the intent is "the base plus one more", the base is the wrong place for the shared part.
- **Profiles do not nest**, and a profile may not contain `profiles` or `$schema`.

Selection order is `TITUSKIRCH_SKILLS_PROFILE`, truthy `CI` for `ci`, repo-local `defaultProfile`, then global `defaultProfile`. Missing detected or private profiles fall back to the base with a notice. An unknown environment selection exits 11. When renaming a profile, update its launchers and schedulers in the same change. Name the selector in any new profile plan.

### The unattended profile

Offer this optional profile to unattended runners. It uses the same selection rules as any other profile.

```json
{
  "profiles": {
    "unattended": { "attended": false }
  }
}
```

`attended: false` disables interviews regardless of `grillWith`. Outward actions still need standing approval. Set `TITUSKIRCH_SKILLS_PROFILE=unattended` in the launcher. A private default selects the profile even for interactive sessions. If the same runner already selects `ci`, offer the setting there instead.

Check every profile for stale branches, labels and templates and report overlays that duplicate the base. For a work loop without an unattended profile, offer one in reconcile. Flag base-level `attended: false` because it also affects local sessions.

Write the file with a leading `$schema` key pointing at the canonical raw URL so editors validate it. Plan → confirm → write.

## Layers — committed, global, repo-local

Append `.json`, `.yaml` or `.yml` to each stem. Discover each layer independently. If multiple files match a layer, report all paths and stop.

| Layer      | Stem                                                                                       |
| :--------- | :----------------------------------------------------------------------------------------- |
| Global     | `$XDG_CONFIG_HOME/tituskirch-skills/config`, else `$HOME/.config/tituskirch-skills/config` |
| Repo       | `.tituskirch-skills` at the repository root                                                |
| Repo-local | `.tituskirch-skills.local` in the main worktree                                            |

Use the discovered file. Default new files to JSON unless YAML is requested. Preserve format, layer, unrelated settings and comments. Decode YAML with `sh "$skill/templates/resolve-config.sh" --document --format yaml "$snapshot"`. Validate against the schema and layer rules, then compare decoded keys and the diff. After confirmation, recheck revision and discovery. Resolve again after writing.

The global file accepts every schema setting. Set `fullGate` only in its base. Global project values default repo base and profile values. The usual profile precedence applies to `x-privateLayer` keys. Repo-local allows `$schema`, `x-privateLayer` and `x-repoLocalLayer` keys, including `verifyRefs`. Each `agents` entry comes whole from its winning layer.

Offer a confirmed move of committed machine keys where appropriate. Put shared values in the repository so the team and CI can reproduce them. A global approval applies only to refinement with a matching `work.refine.scope`. Other approvals and trust require committed evidence.

**Private profiles** follow the [profile rules](#profiles--one-config-several-execution-contexts). Write one only when the user names the context and its changes.

**A repo-local file is written only where it is ignored and untracked.** Set `$local_config` to the discovered or planned filename. Check it from the main worktree:

```sh
main=$(git worktree list --porcelain | awk 'NR == 1 { t = substr($0, 10) } NR == 2 && $0 != "bare" { print t }')
[ -n "$main" ] && cd "$main" || { echo 'no main worktree: the repository is bare' >&2; exit 1; }
local_config=${local_config:-.tituskirch-skills.local.json}
git ls-files --error-unmatch -- "$local_config" >/dev/null 2>&1 && echo tracked
git check-ignore -q -- "$local_config" || echo not-ignored
```

- **Tracked** → never write it: the resolver refuses it. Say so and offer `git rm --cached` plus the ignore rule, both after confirmation.
- **Not ignored** → confirm the rule separately. Use `gitignore-sync add tituskirch-skills` where the CLI manages `.gitignore`, or add the exact path to the committed `.gitignore`. If declined, stop.
- **Found an untracked, unignored local file** → check reports it. Reconcile offers the same separate confirmed rule even without a config write.

**Explain a value from its layer.** The resolver's `--explain` lists each leaf's layer and profile. `selectedBy` identifies the environment, CI detection or the private default. Report private sources without printing values.

The global file lives outside the repo: write it only where the user asks for a personal default, and say in the plan that it applies to every repo they work in.

## Reconcile & check — config exists

1. For a removed release endpoint, start at [Migrate legacy release routes](#migrate-legacy-release-routes). Otherwise validate base, profiles, each layer and their resolved result against schema and repo. Use `--document` for raw global keys and exit 14 diagnostics. Report renamed keys without private values. Leave coexisting keys for the owner.
2. Apply the [legacy dependency check](#legacy-dependency-check), then group the findings.
   - **Retired docs preset** — use `--document` to report `docs.preset` in the base and all profiles. It still resolves and has no effect on sections. Preview removal for confirmed reconcile. Check and unattended reconcile only report. Preserve format, comments and other keys, including `docs: false`.
   - **Legacy review settings** — report `work.review.maxRounds`, `hardCap`, `hints.duringRound` and `hints.onDone` wherever set, including base layers and profiles. Setup leaves them as written and offers none for new config. See **Round limits** and **Where hints go** in `review-issue`'s REFERENCE for effective behaviour and the effects of removal.
   - **Auto-fix** mechanical drift in the repo file, including unknown keys, clear enum fixes, stale scopes, missing `$schema` and key order. Exclude old skill names, legacy release endpoints and `docs.preset`. Offer `work.labels` renames in base and profiles, keeping values: `ready` → `approved`, `working` → `implementing`, `reviewRequested` → `awaitingReview`, `needsHuman` → `escalated`, `done` → `accepted`. Flag old defaults as pins removable after the tracker labels are renamed.
   - **Prompt** for [undecided applicable features](#features--offer-what-the-repo-has-not-decided), new first, and missing or unusable settings. Check `pr.base`, templates, labels and teams. Linear intake requires `linear.team`. An effective Linear queue requires its team, required workspace, `work.linear.statuses` and `work.labels.repo`. Check that the selected `linear.workspace` is reachable.
   - **Report only** redundant inherited defaults, missing template labels, unknown global keys and the [documentation URL review](#documentation-url-review). Preserve deliberate settings and declines. Use `--explain` to flag global-only shared settings like `verify` and `pr.base`. Recommend committing those the team or CI needs.
   - **Report only** old skill keys in `agents` or `maintainRepo.schedule`, including profiles. Use the resolver's rename diagnostics to name their replacements. Leave the keys as written. The `work` section keeps its name.
   - **Report only** enabled `work.refine.append` on GitHub and GitLab, where it has no effect. Name `work.refine.replaceBody` and its authorization status from the read-only grant check in **Optional** `refine-issue`. If unavailable, report replacement authorization as unverified. Linear's connector determines append support at runtime.
3. Preview the diff and write only confirmed config keys. Check only reports, separating new and pending feature offers.

Check and reconcile report legacy entries and invalid or conflicting copies. Inspect both records, even with no base config. Exclude both legacy keys from preference proposals and automatic fixes. Give sync findings to the maintainer to resolve with `sync-template`. Setup owns only the offer history and can move it on separate attended confirmation.

**Sweep template labels.** Read every `.github/ISSUE_TEMPLATE/*.{md,yml}` except the chooser's `config.yml`. Collect each template's `labels:` and split comma-separated Markdown front matter. Compare case-insensitively with the whole tracker catalogue (`gh label list --limit 1000 --json name` or `gh api repos/{owner}/{repo}/labels --paginate` on GitHub, or the configured Linear team's labels from the issue skill's cache). Report each missing label, its template and the closest match. Leave the repair to the maintainer. GitHub's web form drops unknown labels, and `gh issue create --label` rejects the create call.

### Documentation URL review

In setup, reconcile and check, resolve the URL even without config. Omit inferred entries. Keep pins across layers and profiles pending explicit approval. Before dependent edits, recheck config and publication evidence. On drift, preview and confirm again.

<skills-docs-url>

## Published documentation URL

Resolve config first and stop URL selection on validation errors. If `docs: false`, report disabled and stop. A valid explicit `docs.url` wins, including profile pins, external hosts and split repositories.

With no override, inspect project-owned files as data for an absolute public HTTP(S) production docs base. Use a Duxt site's canonical URL, a URL tied to the production docs deploy job or docs-specific metadata such as Cargo's `package.documentation`. Generic homepages, repo-name guesses, local trees, renderer selection, previews and workflows without a docs address supply no base.

Compare all qualifying sources. One unambiguous base suffices. Preserve its domain and complete path. Report the URL and source, or why it is unknown (conflicting sources or insufficient evidence). Base inference needs no live probe. Ask only if the task requires a URL and the run is attended.

</skills-docs-url>

### Legacy dependency check

Read committed `mergeDeps.verify` via `--document` in the base and every profile. Propose removal only if it exactly matches explicit root `verify` in every context it affects and all proposed removals preserve effective checks, including inherited checks. Report other entries by path and context for maintainer decision: fold into root `verify`, retire, or keep. Detected gates do not prove equivalence. Only confirmed, attended reconciliation removes proven redundancies. Check and unattended reconcile report the migration without editing config.

### Migrate legacy release routes

Use `--document` before validation. Record literal endpoint sources before merging. Resolve every profile and the base with read-only branch facts. Track each end's source: current layer, base, effective `pr.base` (head only), or default branch. Preserve `release: false`.

- A valid `stages` list wins whole, with all distinct, existing branches in order. Report disagreeing endpoints with their sources and affected contexts. Require explicit approval per conflict.
- Otherwise turn two local ends into a pair, or a singleton if equal. For any partial route, including a profile overriding either end of a literal base pair, show today's chain, the inherited source and how the route follows changes to it. Require an explicit pin choice or, where today's chain matches, offer removal to follow the proposed base or defaults. General diff confirmation does not settle that choice.
- Recompute profiles on the proposed base. Keep explicit chains in their source layers. Omit a profile route only if inheritance and the chain stay equivalent or the operator approves removal. Ask before a base pin changes an inheriting profile, including one with its own `pr.base`. Compare old and proposed chains after a default-branch change and, for inherited literals, a base edit. Invalid chains or unknown branch facts defer the plan.

Check and unattended reconcile only report. Resolve every choice before writing any part of the file. Preview and confirm one diff preserving `release.promote`, `release.timeout`, `pr.base`, disabled sections, format and comments. Validate the candidate and reread source bytes and branch facts before atomic replacement. Drift cancels confirmation. Declined, ambiguous or failed plans leave the original intact. Migration edits config only.

Report disallowed clone-local keys without their values. For an explicitly requested global edit, compare affected repos and profiles. If scope or inherited facts are unknown, defer. Keep settings in their own layer.

### Scope and title exceptions

Initial setup omits questions and generated values for `commit.scopes`, `commit.scopeVocab`, `pr.title.convention` and `issue.title.convention`. All remain valid exceptions.

Compare behavior with and without each value or vocabulary entry across layers, base and applicable profiles, including inheritance. Use the same evidence: active rules and templates, compatible guidance and exceptions, reliable conventions and structured names, then defaults. Compare candidates, precedence and results. `scope-empty` controls presence independently of the allowlist. Scope history needs about 10 Conventional subjects in 80 and at least 60% or at most 40% scoped. Thin or mixed history falls through to a legal bounded area or enum when either guides scope, else omit it. PR and MR titles fall back to commit conventions then Conventional, applying squash rules where relevant. Issue titles use their own rules and template, then an exception or plain.

Offer removal only for reproducible intent without a known pin. Report conflicts, pins, extras and uncertainty separately, including explicit `false` and inheritance. Preserve them pending confirmation. Exclude language settings. Recheck inputs after diff confirmation and reconfirm changes. An unchanged repeat needs no repair.

## Conversion

From the target checkout, use the canonical schema with the bundled [validator](templates/config-schema.jq). Choose `global`, `repo` or `local` and `json`, `yaml` (default for YAML) or `yml`.

```sh
sh "$skill/templates/convert-config.sh" plan "$layer" "$format" "$schema"
sh "$skill/templates/convert-config.sh" apply "$layer" "$format" "$token" "$schema"
```

Show the plan and use its token only after confirmation. Private previews disclose comment line numbers only. Global recovery storage must be outside Git worktrees. A global or local destination inside Git must be ignored and untracked. Confirm ignore rules separately and preview again.

After interruption or a resolver conflict, show the result of `sh "$skill/templates/convert-config.sh" status "$layer"`. With fresh confirmation, run `complete "$layer" "$token" "$schema"` or `restore "$layer" "$token" "$schema"`. Follow the manual steps if the report names intervening work, including any file retained during retirement.

Report the retained original's path and hash. To restore after success, confirm both paths, stage the retained bytes privately beside the original, and publish without replacing a file before retiring the converted file. Verify exactly one config resolves. Only the user removes the retained original. Keep private recovery data outside Git. Commit a repository conversion's deletion and addition together.

<skills-records>

## Repository records

`.tituskirch-skills.records.json` lives at the root of the current worktree. Commit it with the history it describes. Read it outside preference resolution and fall back only to the unmerged base config. The [records schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json) shares both legacy value shapes. A profile or private layer cannot supply a record.

Set `resolver=$skill/templates/resolve-config.sh`. Read the owning key with the recipe below. Setup check reads both and reports findings only. Pass the preview's snapshot directory for a write plan. A read error names the affected file and entry. For recovery show both copies where readable, or the parse error and the intended source.

```sh
# records-read:begin
read_record() (
  key=$1
  root=${2:-$(git rev-parse --show-toplevel)} || exit
  file=$root/.tituskirch-skills.records.json
  legacy=$(sh "$resolver" --document --repo "$root") || exit
  stored='{}'
  if [ -e "$file" ] || [ -L "$file" ]; then
    [ -f "$file" ] && [ ! -L "$file" ] ||
      { printf '%s: expected a regular file\n' "$file" >&2; exit 1; }
    stored=$(jq -ces 'if length == 1 and (.[0] | type == "object")
      then .[0] else error("expected one records object") end' "$file") ||
      { printf '%s: unreadable records\n' "$file" >&2; exit 1; }
  fi
  [ -n "$legacy" ] || legacy='{}'
  printf '%s\n' "$legacy" "$stored" | jq -ces --arg key "$key" --arg file "$file" '
    def version: type == "string" and test("^[0-9]+\\.[0-9]+\\.[0-9]+\\z");
    def tag: type == "string" and test("^v[0-9]+\\.[0-9]+\\.[0-9]+\\z");
    def text: type == "string" and length > 0;
    def sync: type == "object" and (keys - ["deviations", "tag"] == [])
      and (.tag | tag) and (if has("deviations") then
        .deviations | type == "array" and all(.[];
          type == "object" and keys == ["item", "reason", "revision", "verdict"]
          and (.item | text) and (.reason | text) and (.revision | tag)
          and (.verdict == "skip" or .verdict == "keep"))
      else true end);
    def valid: if $key == "featuresOffered" then version else sync end;
    .[0] as $base | .[1] as $new
    | ($new | keys - ["$schema", "featuresOffered", "syncTemplate"]) as $unknown
    | if $unknown != [] then error("\($file): unknown fields \($unknown)")
      elif ($new | has("$schema") and (.["$schema"] | type != "string"))
      then error("\($file): invalid $schema")
      else . end
    | ($base | has($key)) as $old | ($new | has($key)) as $current
    | if $old and ($base[$key] | valid | not)
      then error("base config: invalid legacy \($key) \($base[$key] | tojson)")
      elif $current and ($new[$key] | valid | not)
      then error("\($file): invalid \($key) \($new[$key] | tojson)")
      elif $old and $current and $base[$key] != $new[$key]
      then error("\($file): \($key) differs: legacy \($base[$key] | tojson), records \($new[$key] | tojson)")
      elif $current then {source: (if $old then "both" else "records" end), value: $new[$key]}
      elif $old then {source: "legacy", value: $base[$key]}
      else {source: "missing", value: null}
      end'
)
# records-read:end
```

**Move only the owner's entry.** Show both file diffs in a separate attended plan before changing the value. Validate and read back the destination before removing the legacy key. Confirm the source removal alone for equal copies. Preserve corrupt or unequal copies until the maintainer confirms which valid copy or Git revision to restore. Then start a fresh plan. Check and unattended runs only report the legacy entry and owner. Unrelated preference operations may proceed.

**Apply against the preview.** Both owners run the confirmed apply, from its fresh comparison through read-back, under this worktree lock. A busy lock stops the write. After interruption, inspect both files and verify the writer ended before clearing its lock.

```sh
# records-lock:begin
with_records_lock() (
  gitdir=$(git rev-parse --absolute-git-dir) || exit
  lock=$gitdir/tituskirch-skills-records.lock
  mkdir -- "$lock" || exit
  trap 'rmdir -- "$lock"' EXIT
  trap 'exit 1' HUP INT TERM
  "$@"
)
# records-lock:end
```

Under the lock, recheck the worktree revision, file discovery, kinds, modes, bytes and relevant preferences captured for the plan. Compare each live file against its expected state again just before replacing it. On drift, preserve the edit and require fresh confirmation.

Before normal dependent writes, validate the full records file and proposed replacement. Both key checks in the reader implement the schema shape for offline use. A confirmed recovery can replace the damaged entry using the selected source. Preserve the other owner and any schema pointer. Stage replacements in their destination directories, preserve existing access bits and rename after validation. A legacy edit preserves config format, comments and other keys. Validate and decode that candidate too. Read back each replacement, compare to the validated candidate and stop on failure. Report exactly what landed and reconcile before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff from the current record. Validate and read back the base config before removing the entry from the records file. Reverting the migration commit also restores the legacy layout at that revision.

</skills-records>

## Features — offer what the repo has not decided

A **feature** is a config key that switches on something a skill otherwise does not do, answerable with yes or no. Which keys are features is marked in the schema — an `x-feature` annotation beside the key — and [`templates/features.json`](templates/features.json) is the catalogue generated from those marks for this installed version. Each entry carries:

| Field       | Meaning                                                                                      |
| :---------- | :------------------------------------------------------------------------------------------- |
| `id`        | the stable identity — it survives a key's rename, so a decision is never asked twice for one |
| `key`       | the dotted config path the answer is written to                                              |
| `summary`   | the one sentence shown to the human                                                          |
| `recommend` | `yes` or `no` — the default recommendation, before the repo's own signals                    |
| `since`     | the release that introduced the feature                                                      |

The catalogue's `version` is the newest `since` it lists. **Offer only what the catalogue lists** — a schema fetched from `main` may mark a feature the installed skills cannot read yet, and a yes to it would switch on nothing.

**Decided or not is read off the key, nothing else.** Look in the **base** config, not the resolved one — a profile's overlay is a context's value, not the repo's decision:

- **Set to any value, `false` included** → decided. Never offered again, never reported as drift. `false` is the **recorded decline**, so this one default is written although resolution would supply it: an unset key is the only other state, and it already means "not asked yet".
- **Absent** → not decided yet, and offered.
- **A section set to `false`** keeps its old meaning — the skill is disabled for the repo. Its features are **not applicable**, not declined; a section `false` is never written to record a decline.

**Applicable** means the skill that reads the key can run here and the key does something in this repo's setup, as its schema description states. No section may be disabled, and per feature:

| Feature                       | Applicable only where                                                                                                                                      |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release.promote`             | `release` detects release-please, release-me or bumpthis and **its resolved chain has an edge** (below)                                                    |
| `mergeDeps.merge`             | a dependency bot opens requests                                                                                                                            |
| `mergeDeps.zeroMinorIsMajor`  | `mergeDeps.merge` is `"grouped"` or `"all"` — the only ceilings that let a minor through, so the only ones where tiering it as a major changes what merges |
| `maintainRepo.schedule`       | `maintainRepo` is not `false`                                                                                                                              |
| `verifyCi`                    | GitHub worktree PRs use an equivalent exact-head workflow and declared tiers                                                                               |
| `work.*`                      | the repo runs the work loop                                                                                                                                |
| `work.refine.append`          | `refine-issue` can run — `work` is not `false` — and has a tracker to write to, `work.tracker` else `issue.tracker`; the work loop itself need not run     |
| `triageInbox.comment`         | `triage-inbox` has a tracker to post to — `work.tracker`, else `issue.tracker` — and `triageInbox` is not `false`                                          |
| `superviseRepo.closeAccepted` | A tracker that has a close (below), and neither `work`, `superviseRepo` nor `superviseRepo.review` is `false`                                              |

**The release chain** is explicit `release.stages` or the current `[pr.base, default branch]`, reduced to `[default branch]` when the integration target is absent or equal. A single stage has no promotion edge. **A tracker has a close** where `work.tracker`, else `issue.tracker`, is not `local`, and on Linear `work.linear.states.done` is mapped.

Use the consuming skill's applicability rules. Leave inapplicable keys unset.

**New against pending.** Read `featuresOffered` with [the records reader](#repository-records). An applicable undecided feature whose `since` exceeds that version is _new since the last offer_; the rest are _still undecided_. List _"new since the last offer"_ before _"still undecided"_, which includes prior deferrals. Without history, all are pending. With unreadable or conflicting history, report the cause and stop the feature offer and history write. Keep unrelated preference operations available.

**A confirmed attended offer records its catalogue version**, including offers whose only answers are explicit deferrals. Compare version components numerically and keep the higher version. Preview the actual answer edits and record diff together. After a confirmed legacy move, use a fresh offer plan. Under the shared lock, recheck both files, write and verify the preference answers, then write and verify the history. Check, unattended runs, empty offers and applying returned decision records leave history alone.

For example, after a confirmed offer advances history from `0.11.0` to `0.31.0`, a feature introduced at `0.31.0` and deferred there is pending on the next run.

Offer after setup or reconcile, on `features`, or when a run sees a new applicable feature (any unset applicable feature without a baseline). A deferral alone triggers no offer. `maintain-repo` reaches it via reconcile. **check** reports without asking.

**Each feature gets its own answer**, shown with its sentence and its recommendation — the catalogue's, adjusted where the repo's signals say otherwise, with the signal named (a `dev` branch and a promotion workflow make `release.promote` a yes):

| Answer      | Writes                                                                    |
| :---------- | :------------------------------------------------------------------------ |
| **yes**     | the key's on-value (below)                                                |
| **no**      | `false`, on the feature key itself — `schedule: false`, never the section |
| **not now** | nothing — the feature stays unset and is offered again next run           |

Use `true` for a boolean, the proposed enum option (ask if several fit), and the repo's label string. For `verifyCi`, confirm the filename and complete job names, then write `{workflow, jobs}`. Offer for GitHub worktree PRs with declared tiers and an active workflow whose listed jobs check out, assert and fully verify the exact PR head. Confirm it runs after readiness and updates. If unproven, omit the offer.

Setup and reconcile may present the features as one list, but **a list shown records nothing**: a feature the human did not answer is _not now_. A yes never creates the label or workflow the feature relies on — it names what is missing, and creating it stays the human's.

**Unattended (`attended: false`), nothing is recorded.** The run asks nothing and writes neither feature answers nor history. Its report names each applicable undecided feature under _"new since the last offer"_ or _"still undecided"_, and then carries every one of them as a **decision record** ([Decision records](#decision-records)) — returned directly, one JSON array under a `Decision records` heading, the way a terminal export is. One feature is one record:

| Field         | For a feature                                                                                           |
| :------------ | :------------------------------------------------------------------------------------------------------ |
| `id`          | the catalogue's `id` — stable across exports and across a key's rename                                  |
| `question`    | whether to switch on the key, with the catalogue's `summary`                                            |
| `options`     | `yes` and `no`, each stated as the decision taken — switch the key on, write `false` to it              |
| `recommended` | `yes` or `no` — the recommendation the offer would show, the catalogue's adjusted by the repo's signals |
| `dependsOn`   | empty — an applicable feature never waits on another's answer                                           |
| `status`      | `answerable`                                                                                            |
| `target`      | `artifact`, the discovered `path`, `revision` hashed as [for any artifact](#decision-records)           |
| `answer`      | `null`                                                                                                  |

_Not now_ is the record's own `{ "deferred": true }`, never an option.

```json
{
  "version": 1,
  "id": "parallel-workers",
  "question": "Switch on work.parallel? The implement drain runs several workers at once, …",
  "options": [
    { "id": "yes", "text": "Switch on work.parallel." },
    { "id": "no", "text": "Decline it: write work.parallel: false." }
  ],
  "recommended": "no",
  "dependsOn": [],
  "status": "answerable",
  "target": {
    "type": "artifact",
    "path": ".tituskirch-skills.json",
    "revision": "<blob hash>"
  },
  "answer": null
}
```

The config file is untouched by the export. **A returned answer is applied by an attended run of this skill**, under the rules for applying one below, and written exactly as the same answer given in the offer: yes the key's on-value, no `false`, deferred nothing. Applying returned answers leaves offer history alone. Delivery to an inbox waits until an inbox consumer exists; there is none today.

**Other skills point, they do not ask.** A skill that reads a feature key and finds it unset prints **one line** on its first use in a run, naming the feature and `tituskirch-skills-setup`, and goes on with the default. It writes nothing, asks nothing, and a decided feature — `false` included — keeps it quiet, as does one this skill would not offer here because it is inapplicable. **Once per run, whoever reads the key:** a queue's line covers the keys its workers read, so a worker a queue started prints none of its own, and a worker run directly prints its own.

| Key                           | Pointed at by                                                       |
| :---------------------------- | :------------------------------------------------------------------ |
| `release.promote`             | `release`                                                           |
| `mergeDeps.merge`             | `merge-deps`                                                        |
| `mergeDeps.zeroMinorIsMajor`  | `merge-deps`                                                        |
| `maintainRepo.schedule`       | `maintain-repo`                                                     |
| `verifyCi`                    | `implement-issue` and `review-issue`                                |
| `work.parallel`               | `implement-issue-queue`, `review-issue-queue`, `refine-issue-queue` |
| `work.refine.append`          | `refine-issue`, in its autonomous mode, and `refine-issue-queue`    |
| `triageInbox.comment`         | `triage-inbox`                                                      |
| `superviseRepo.closeAccepted` | `supervise-repo`                                                    |

<skills-decision>

## Decision records

One open decision as data: what is asked, what can be answered, and where the answer has to go.
**Version 1**, and every record states it, so a consumer can refuse a shape it does not know rather
than misread it. Fields may be added within a version; a field changing meaning or disappearing is a
new version.

```json
{
  "version": 1,
  "id": "export-format",
  "question": "Store the export as JSON Lines or as CSV?",
  "options": [
    {
      "id": "jsonl",
      "text": "Store it as JSON Lines, so nested fields survive."
    },
    {
      "id": "csv",
      "text": "Store it as CSV, so a spreadsheet opens it directly."
    }
  ],
  "recommended": "jsonl",
  "dependsOn": [],
  "status": "answerable",
  "target": {
    "type": "issue",
    "ref": "github:octo/app#42",
    "revision": "2026-12-03T10:15:00Z"
  },
  "answer": null
}
```

| Field         | Holds                                                                                                                                                                                                                                       |
| :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `version`     | `1`.                                                                                                                                                                                                                                        |
| `id`          | The question's stable id, unique within its set. The same decision keeps its id across exports; a new one never reuses an old one. Ids a source already gives its decisions are taken as they are; otherwise a lowercase slug, `[a-z0-9-]`. |
| `question`    | The decision as the run named it, in the configured language.                                                                                                                                                                               |
| `options`     | Each option's stable `id` — the source's own, such as an option letter, where it has one — and its `text`, stated as a decision taken. Empty for a decision asked in prose.                                                                 |
| `recommended` | The id of the recommended option, or `null` where there is none.                                                                                                                                                                            |
| `dependsOn`   | The ids of the decisions whose answers this one waits on; empty when it waits on none.                                                                                                                                                      |
| `status`      | `answerable` when every decision in `dependsOn` is answered, `pending` otherwise.                                                                                                                                                           |
| `target`      | Where the answer is written back — `issue`, `artifact` or `terminal` (below).                                                                                                                                                               |
| `answer`      | `null` on export. An answer is one of `{ "option": "<id>" }`, `{ "text": "…" }` or `{ "deferred": true }`.                                                                                                                                  |

**Every record leaves room for a free answer and for deferral.** That is the dialog's escape, in data
form: an answer off the options is `text`, and declining for now is `deferred`. A decision asked in
prose has no options and takes `text` only.

**`status` is about answerability, not about being answered** — an answered decision is not
exported at all. **Only an answerable record can be answered.** A `pending` one is listed so the whole set is
visible, never offered for an answer: its question may change once its prerequisite is answered, so
it is reconsidered then — re-exported as `answerable`, reshaped, or dropped because the answer closed
it.

**The target is typed**, and it names a revision so a late answer can be checked against what it was
given for. **The revision names the text the decisions were read from**, never a pointer near it: a
commit does not change when its file is edited and left uncommitted, so it cannot tell the plan the
human read from the one that stands now. That is why an artifact's revision is the hash of its
contents.

| `type`     | Further fields                                                                                                                                                                                                                                                |
| :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `issue`    | `ref` — tracker-qualified (`github:owner/repo#42`, `gitlab:group/repo#42`, `linear:ENG-123`, `local:<id>`); `revision` — the body's last-edit time or revision id when exported; `proposal` — only where the question exists only in a pending append (below) |
| `artifact` | `path` — the file, relative to the repo root; `revision` — the git blob hash of the file's contents as read (`git hash-object --no-filters -- "$(git rev-parse --show-cdup)<path>"`), committed or not                                                        |
| `terminal` | none — nothing is written back; the answer lives in the report                                                                                                                                                                                                |

### Where the records live

**The source decides, never the channel the answers come back through.**

- **Issue refinement** keeps the current set in the issue body as the `Open questions` block that
  `refine-issue` defines — readable entries, appended and never edited — and carries the same
  decisions as records in its unit result. A record for such an entry takes the entry's ids: the
  question's `OQ-<n>` and each option's letter, so the entry in the body and the record outside it
  name one decision the same way. Which entries are still open — none named by a later `Decided`
  entry — is `refine-issue`'s rule, and an answered entry is not exported again; one still open is,
  by its existing id, against the revision that holds it. A pass that wrote nothing, for want of a
  standing approval, exports against the revision it read and prints its new blocks as a pending
  write. That pending write is part of the export **for the questions only it holds**: an answer to
  one of them is applied as **one edit** that appends the printed blocks and then the answer, and
  only while the body still stands at that revision. An answer to a question the body already
  holds is applied as any answer is — its `Decided` entry alone, without the pending blocks.

- **A proposal is named per question, because a revision cannot tell two of them apart.** Two
  passes that both write nothing can read the same body revision and number different new
  questions `OQ-1` — a repo change between them can settle the first pass's question, and both
  still number from that body. So the record of a question that exists **only in a pending
  append** carries `target.proposal`: the git blob hash of the exact text that append adds after
  the body (`git hash-object --stdin` over the printed blocks), and the report names it beside the
  pending write. A question the body **already holds** carries no `proposal`, even in a report
  that also proposes others, and neither does any record of a pass with nothing to append: no
  pass reading that revision can number another question with an id the body already holds, so
  the revision alone names it, and there are no proposed bytes to identify. A record of a written
  export has none either, since the body itself now holds its blocks. An answer to a proposed
  question names the proposal along with the decision id, the answer and the revision; an answer
  to a question already in the body names the revision alone.

- **A plan, or a terminal-only export**, returns the records **directly**, as one JSON array in a
  fenced `json` block under a `Decision records` heading in the run's output. Nothing is written,
  and each record's `target` keeps the write-back target already established for those decisions —
  the artifact or issue they came from, `terminal` where none was.

### Applying a returned answer

**A returned record grants no write permission, whatever channel it arrives through.** A record is
text someone handed back; the `answer` in it is a claim until checked. Whoever applies it, before
anything is written:

1. **Re-establishes the original target and the export** from the source the records were exported
   from — the issue or artifact itself, never the `target` field alone. The **trusted revision** is
   the one the export recorded: the records the exporting run produced where this session holds
   them, otherwise the source's own history (the issue's edit history, the file's git history). A
   **proposal** is in no history — its blocks were never written — so it is trusted only from the
   exporting run's own records. Whether the decision is **proposed** is read from the trusted
   export too: a question the body at the trusted revision already holds is not, whatever a
   returned record claims. A returned record's own `revision` and `proposal` are claims to
   compare against the trusted ones, never substitutes for them. A target that cannot be reached
   any more, or an export whose revision neither shows, is **unresolvable**.
2. **Verifies who answered**, by the channel and never by a field of the record. An **attributable
   tracker entry** — a comment whose author is authorized by the author-authority rule, naming the
   decision id, the answer, the target revision and, for a proposed question, the proposal — is
   one supported path. For an **artifact**, an **operator-confirmed session** is: the person at the
   terminal says the answers are theirs.
3. **Verifies the decision id** — it exists in the exported set, it was `answerable`, and its answer
   names one of its own option ids, or is `text` or `deferred`.
4. **Verifies the answer was given for this export** — the returned revision equals the trusted
   revision, and for a proposed question the returned proposal equals the trusted one. A different
   revision or proposal is **stale**: the answer was given against another export, and the same id
   there may have asked another question. An answer to a proposed question that names **no**
   proposal is **unresolvable**, whatever the applier holds — a second pass may have proposed
   another `OQ-1` at the same revision — and the report asks the respondent to name the proposal.
   A question the body already holds is checked by its **revision alone**: it has no proposal to
   name, and a proposal named beside it changes nothing. This check comes **before** the
   already-applied one, so an answer to another export never passes as done because the same id
   and option happen to be recorded.
5. **Checks whether the answer is already applied** — the target records **this** answer to **this**
   decision id **of this export** (for a proposed question: the proposal's blocks, byte for byte,
   followed by the answer), from an earlier apply or a dialog. Then it counts as done and nothing is
   written again, even though that very write moved the target's revision. This check comes
   **before** the current-revision check: otherwise a retry of an answer that already landed reads
   as stale.
6. **Verifies the target still stands at the trusted revision** — an issue's current body
   revision, an artifact's current contents hashed the same way. A target that moved since the
   export — while not already recording this answer — is **stale**. A **different** answer at a
   moved revision is held as stale too, never written over the one that moved it.

Then the **complete edit is previewed and confirmed once per target**, and **the target is read
again after the confirmation, immediately before the write** — for an issue, **its revision and
its body together**: the revision compared with the one the preview was built on and the body
compared byte for byte with that text; for an artifact, its contents hashed the same way. **Either one
moved → the preview is discarded, nothing is written, and the target is reported stale**: the
confirmation covered an edit to a text that no longer stands, and writing it would replace
whatever moved it. Equal bytes do not save a moved revision — an edit that was made and then
undone during the confirmation leaves the body as it was and the revision newer, and the answer
still names the old one. A retry whose exact answer is already recorded is still done at step 5.
Only a target that still stands is written, through the **same path as an answer given in a
dialog** — a `Decided` entry in the issue body, or the artifact's own conventions. A remote body
write still replaces the whole body and no forge offers a compare-and-swap, so the re-read narrows
the window rather than closing it: the issue write is read back afterwards, the way `refine-issue`
writes its `Decided` block, and a concurrent edit it replaced is reported.

- **Already applied** — the target already records this answer to this decision → it counts as
  done, and nothing is written twice.
- **Stale or unresolvable** — at any check, or at the re-read after the confirmation → report it
  and write nothing. The decision is answered again against a fresh export.
- **Deferred** → the decision stays open; nothing is written for it.

</skills-decision>

## Config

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
- **`--explain`** gives key layers, profiles and `selectedBy`. In plans and reports, name global keys used and standing approval sources. Omit private values.
- **`--revision REV`** pins the repo layer. `--committed-only` reads that layer under the selected profile. Without repo config, layered reads can still use private settings. `--repo DIR` supplies clone context.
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

**Unattended outward actions require standing approval for the actual action, target and scope.** The `approved` label covers that issue's implementation push and hand-off. For config-based approval, verify the action and destination in the governing pushed repo config with `--committed-only`. Only refinement grants can also come from the global layer, within their explicit scope. Merging into the default branch and releasing always require a human.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>
