# tituskirch-skills-setup — reference

## Installation freshness

Inspect the loaded entry point.

```sh
python3 "$skill/templates/installation.py" freshness --loaded "$skill/SKILL.md"
```

Batch `--loaded` paths. Report each copy once using its local upstream or receipt evidence. Show status, revisions, date, dirty state and next step. Continue valid runs. Refresh only on request.

## Setup — config missing, or a section incomplete

Walk the sections; per section, propose from detection, ask only the **essentials**, and leave everything else an editable key. `false` for a whole section disables its skill outright.

**Tracker choice.** Offer reachable GitHub, GitLab, Linear, local and none. Verify the code destination with `--forge`. Native trackers require the verified provider. For Linear show responding workspaces and teams. Local files work offline. For none, leave the section out or disable it with `false`. Release supports GitHub.

Preference keys at the root include `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grilling`, `attended`, `launcher`, `agents`, `preview`, `links`, `taskAllowance`, `trustedBots`, `trust` and `defaultProfile`. Propose `verify` from the repository's check command and `verifyRefs` only for Git history it needs. Offer `verifyTiers`, `launcher`, `agents` and `preview` only on request.

The legacy root records `featuresOffered` and `syncTemplate` follow the [records migration](#repository-records).

- **root `language`** — existing config / repo language → ask → default `en`.
- **`commit`** — omit unless recording message language or instructions.
- **`pr`** — `false`-or-omit; Propose `base` when the repo integrates onto a non-default branch (e.g. a `dev` branch exists).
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
- **`docs`** — `false` opts out. Language inherits root. Offer `instructions` for wording. Enabled documentation sources use Duxt rules, including sources published by another repository.
- **`work`** — only for a repo running queues. Set `branch` as needed (default `worktree`). Set lifecycle labels only for a different spelling or `false`. Report required missing labels. Local state keys apply only where configured, without label strings. Leave local `reviewing` off.
  - **Linear workflow state.** Offer `linear.states` using real team states. With no map the queue moves labels only. Use a pre-release state such as Ready for release for `accepted` and include it in `statuses` so a human can hand the issue back by relabelling it. Map terminal `done` only if a writer uses it: Linear's integration when `pr.base` is the default branch, or the repo’s release skill. Otherwise leave it unmapped.
  - **Linear automation.** Mapped states are best-effort writes. Linear's GitHub integration writes the same field on PR events regardless of labels. Turn that automation off and keep `statuses` wide enough for all legitimate eligible states, including human moves. Extend it to cover automation states only with a real approval label. With `labels.approved: false`, silence the automation or restore a positive label gate. Unmapping `linear.states` leaves selection by `statuses` in force.

- **`trust`** — omit it for most repos: `trust.refine` and `trust.test` both default to `authority`, the author-authority rule as written. Propose `"manual"` for `refine` only when the user wants every issue, the maintainers' own included, to wait for an explicit adoption before refinement, and for `test` only when every pull request's head, the maintainers' own included, should wait for an approval naming its SHA before `review-external-pr` runs its checks. It can only tighten — there is no value that lets an author below the authority rule through — and it is never written into a profile, which the schema refuses.
- **`triageInbox`** — offer `comment` only for repos triaging new issues. It defaults to report-only. Posting needs express opt-in.
- **`superviseRepo`** — only when the repo wants something other than the defaults: `refine`, `implement`, `review` and `maintain` are all `true`, so write one only to switch that part off. `closeAccepted` is the key worth asking about: it defaults to `false` (accepted issues stay open), and `true` is the repo's standing approval for closing the issues a supervised run accepted.
- **`attended`** — defaults to `true`. Set `false` in the selected unattended profile or in the [repo-local file](#layers--committed-global-repo-local) for a machine used only unattended.
- **`profiles`** — write one only when the user names the context and changes. Offer the [unattended profile](#the-unattended-profile) for a work loop or named unattended runner when no profile sets `attended: false`. A decline writes nothing.

After the sections, use [Features](#features--offer-what-the-repo-has-not-decided) to offer applicable features. Use the section rules above when a yes needs a value.

### Tracker and feedback destinations

Use this review in the setup and reconcile plans before confirmation, and in the read-only check.
Use the proposed effective values for a plan and the current resolved values for check. Cover the
base and each profile that changes a destination or fallback. Verify the repository independently of tracker settings. Show these independently:

- **Code host** — verified provider, host and full path. A forge-native tracker must match the code forge and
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

`profiles` holds partial configs merged onto the base when selected. Here CI opens worktree pull requests and local sessions commit directly to `dev`.

```json
{
  "work": { "branch": "branch:dev" },
  "profiles": {
    "ci": { "work": { "branch": "worktree" }, "release": false }
  }
}
```

- **Write only the delta.** The overlay merges recursively, so a profile changing `work.branch` inherits other `work` keys. Repeating base values pins them.
- **Validate the merged result.** Profile fragments use partial section shapes, allowing e.g. `{"tracker": "linear"}`. Required keys and cross-key rules apply after merging.
- **Arrays and scalars replace.** A profile setting `commit.scopeVocab` supplies the whole list.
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

`attended: false` disables interviews regardless of `grilling`. Outward actions still need standing approval. Set `TITUSKIRCH_SKILLS_PROFILE=unattended` in the launcher. A private default selects the profile even for interactive sessions. If the same runner already selects `ci`, offer the setting there instead.

Check every profile for stale branches, labels and templates and report overlays that duplicate the base. For a work loop without an unattended profile, offer one in reconcile. Flag base-level `attended: false` because it also affects local sessions.

Write the file with a leading `$schema` key pointing at the canonical raw URL so editors validate it. Plan → confirm → write.

## Layers — committed, global, repo-local

Append `.json`, `.yaml` or `.yml` to each stem. Discover each layer independently. If multiple files match a layer, report all paths and stop.

| Layer      | Stem                                                                                       |
| :--------- | :----------------------------------------------------------------------------------------- |
| Global     | `$XDG_CONFIG_HOME/tituskirch-skills/config`, else `$HOME/.config/tituskirch-skills/config` |
| Repo       | `.tituskirch-skills` at the repository root                                                |
| Repo-local | `.tituskirch-skills.local` in the main worktree                                            |

Edit the discovered file and preserve format, layer, other keys and comments. Default new files to JSON. Decode YAML with `sh "$skill/templates/resolve-config.sh" --document --format yaml "$snapshot"`. Validate layer and schema, review decoded keys and diff, recheck revision and discovery after confirmation, then resolve after writing.

Global accepts all schema settings. Global project values default repo settings. Repo-local allows `$schema`, `x-privateLayer` and `x-repoLocalLayer` keys such as `verifyRefs`. Resolve each whole skill or role entry by file and profile overlay. Own entries win over roles, including `false`.

Offer to move committed machine keys where appropriate, with confirmation. Keep shared values in the repo for team and CI reproducibility. Global approval covers only refinement with matching `work.refine.scope`. Other approvals and trust require committed evidence.

**Private profiles** follow the [profile rules](#profiles--one-config-several-execution-contexts). Write one only when the user names the context and its changes.

**Write repo-local files only when ignored and untracked.** Set `$local_config` to the discovered or planned filename. Check from the main worktree.

```sh
main=$(git worktree list --porcelain | awk 'NR == 1 { t = substr($0, 10) } NR == 2 && $0 != "bare" { print t }')
[ -n "$main" ] && cd "$main" || { echo 'no main worktree: the repository is bare' >&2; exit 1; }
local_config=${local_config:-.tituskirch-skills.local.json}
git ls-files --error-unmatch -- "$local_config" >/dev/null 2>&1 && echo tracked
git check-ignore -q -- "$local_config" || echo not-ignored
```

- **Tracked** → never write it: the resolver refuses it. Say so and offer `git rm --cached` plus the ignore rule, both after confirmation.
- **Not ignored** → confirm the rule separately. Use `gitignore-sync add tituskirch-skills` where the CLI manages `.gitignore`, or add the exact path to the committed `.gitignore`. If declined, stop.
- **Untracked, unignored local file** → check reports it. Reconcile offers the same separately confirmed rule even without a config write.

**Explain provenance** with `--explain`: layer, profile, inherited `sourcePath` and `selectedBy`. Report private sources without values.

Write the external global file only on request for a personal default. State in the plan that it applies across repos.

## Reconcile & check — config exists

1. Run the [integration migration check](#migrate-optional-integration-controls) and [retired docs check](#retired-docs-settings) before validation or auto-fix. See [release migration](#migrate-legacy-release-routes) for removed endpoints. Validate each base, profile and resolved config against schema and repo. Use `--document` for raw keys and exit 14 diagnostics. Report renames, redact private values and keep coexisting keys.
2. Group findings after the [legacy dependency check](#legacy-dependency-check).
   - **Legacy review settings** — report `work.review.maxRounds`, `hardCap`, `hints.duringRound` and `hints.onDone` in every base and profile. Keep them and omit them from new config offers. See **Round limits** and **Where hints go** in `review-issue`'s REFERENCE for behaviour and removal effects.
   - **Auto-fix** mechanical repo drift such as unknown keys, clear enum fixes, stale scopes, missing `$schema` and key order. Exclude old skill names, legacy release and forge settings and retired docs keys. Offer base and profile `work.labels` renames with values intact. Map `ready` → `approved`, `working` → `implementing`, `reviewRequested` → `awaitingReview`, `needsHuman` → `escalated` and `done` → `accepted`. Flag old defaults as pins removable after tracker label renames.
   - **Prompt** for [undecided applicable features](#features--offer-what-the-repo-has-not-decided), new first, and missing or unusable settings. Check `pr.base`, templates, labels and teams. Linear intake needs `linear.team`. Linear queues need a team, any required workspace, `work.linear.statuses` and `work.labels.repo`. Check reachability of the selected `linear.workspace`.
   - **Report only** redundant inherited defaults, missing template labels and unknown global keys. Preserve pins and declines. Use `--explain` to flag global-only settings the team or CI needs in the repo, such as `verify` and `pr.base`.
   - **Report only** renamed skill keys in `agents` and `maintainRepo.schedule`, including profiles. Cite replacements. Keep the keys and `work`'s name.
   - **Report only** enabled `work.refine.append` on GitHub and GitLab, where it has no effect. Name `work.refine.replaceBody` and its authorization status from the read-only grant check in **Optional** `refine-issue`. If unavailable, report replacement authorization as unverified. Linear's connector determines append support at runtime.
3. Preview and write confirmed keys. Check reports new and pending offers separately.

Compare stored workers (`--document`) with `--with-provenance`. Report redundant exceptions and cite invalid entries' sources. Legacy own escalation outside dependencies uses the pass session and suppresses inheritance. Offer removal or a supported entry for confirmation.

Consolidate on request only. Before confirmation, show old and proposed effective assignments for each skill and slot across layers and profiles. Include unchanged assignments, which skills inherit or stay opted out, and all differences and ambiguities. Preserve layers and redact private values.

Check and reconcile report all records even without config, including invalid or conflicting legacy copies. Keep legacy keys out of preference proposals and auto-fixes. Refer scaffold findings to `sync-template`. Move legacy offer history only on separate attended confirmation.

**Sweep template labels.** Verify origin for the native tracker before querying. Split `labels:` in `.github/ISSUE_TEMPLATE/*.{md,yml}` except `config.yml`. Match case-insensitively via `gh label list --repo "$qualified" --limit 1000 --json name`, `gh api --hostname "$host" "repos/$repository/labels" --paginate` or the Linear team cache. Report missing labels, templates and closest matches.

### Retired docs settings

In each discovered layer, decode a snapshot with `--document`. Report these paths, including explicit nulls and inactive profiles:

```jq
def retired($prefix):
  .docs | objects | keys_unsorted[]
  | select(. == "preset" or . == "render") | $prefix + ["docs", .];
retired([]),
(.profiles | objects | to_entries[] | .key as $name | .value | retired(["profiles", $name]))
```

These keys still resolve and have no authoring effect. Exclude only the reported paths from the validation view of an existing document. New configs reject both keys. Check and unattended reconcile only report. In attended reconcile, show a separate removal diff. Confirm each affected file, then recheck its bytes and layer. Edit the original format in place, preserving comments, other settings, `docs.url` and disabled docs blocks. Reparse and resolve afterwards. Retain the original for reversal. If a surgical edit cannot preserve annotations, defer it.

### Documentation URL review

Resolve even without config. Omit inferred entries and keep layer and profile pins pending approval. Recheck config and evidence before dependent edits. On drift, preview and confirm again.

<skills-docs-url>

## Published documentation URL

Resolve config first. Report errors or `docs: false` and stop selection. Valid explicit `docs.url` wins, including profile pins and external hosts.

Compare project files as data for an absolute public HTTP(S) docs base. Use production Duxt or deploy URLs or docs-specific metadata (e.g. Cargo `package.documentation`). Exclude generic homepages, guesses, local trees, renderer choice, previews and jobs with no docs address.

One unambiguous base suffices. Keep its domain and full path. Report the URL and source or why it is unknown. Ask only if the task needs the URL and the run is attended. Inference needs no live probe.

After any confirmation or wait and before each README edit that relies on inference, resolve config again and recheck publication evidence. On change, reassess layout, links and coverage, then preview and confirm under the skill's write rules.

</skills-docs-url>

### Batch limits

Offer no batch allowance or legacy assessment cap. Write `taskAllowance` only on explicit request. Check and reconcile use the resolver's `--task-limits` for base and profiles. Report effective ceilings and deprecated `work.cap` and `triageInbox.cap` in their original layers. Preserve both keys and `mergeDeps.cap` until the operator explicitly changes them.

### Migrate legacy forge settings

Use `--forge-legacy` to locate `forge` and `forgeHost` in the base and every profile of the supported layers. Independently verify the Git destination for each affected context with `--forge`. Show the location and whether each value matches, conflicts, was unset or could not be verified. Legacy values grant no destination and stay outside effective config. Preserve existing restrictions on repo-local keys.

Offer a diff removing the entries only through confirmed reconcile. Leave unresolved conflicts pending until the operator reconciles the intended destination. Remove a profile made empty by the migration only with the same confirmation, accounting for selectors that name it. Keep remotes, credentials and tracker settings intact.

### Legacy dependency check

Read committed `mergeDeps.verify` via `--document` in the base and every profile. Offer removal only if explicit root `verify` matches in every affected context after all removals, including inheritance. Report other entries for the owner to fold into root `verify`, retire or keep. Apply only after attended confirmation.

### Migrate optional integration controls

Use `--document` on global and repo layers, including inactive profiles. Exclude these keys from auto-fix. Map each old key to its fixed skill and new control:

- `grillWith` → `grilling` (skill and control).
- `work.diagnoseWith` → `diagnosing-bugs` → `work.diagnosingBugs`.
- `work.resolveConflictsWith` → `resolving-merge-conflicts` → `work.resolveConflicts`.

The fixed name maps to `true`. Legacy `false` and `null` map to `false`. A custom name requires an explicit choice between the fixed skill and disabling it. Report contradictory pairs and resolve them explicitly.

Keep legacy settings in their layers and profiles until all readers and any shared resolver are upgraded. Then compare effective controls before and after the edit across layers, base and all profiles. Omit explicit `true` only if every context stays equivalent. Keep it where it overrides inherited `false`. Defer global edits with unknown effects. Preview and confirm the diff. Preserve format and comments. Check and unattended reconcile only report.

Before rolling back any reader, restore equivalent legacy keys in the base and profiles. Use the fixed names for enabled controls and `false` for refusals. Validate effective settings with the older resolver before restoring readers. An absent legacy conflict key defaults to allowing conflict edits.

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

## Migration preview

Use the installed [read-only inventory](templates/migrate.py) from a worktree with the matching trusted schema. It inspects the root, legacy XDG or HOME config, the main worktree's local files and all profiles, including inactive ones. Keep its report, snapshots, receipts and observations private. Display no private values, paths, profile names or commands. Use stable row numbers within a preview. Resolve each privately with the operator. New decisions require independent authority.

```sh
tool=$skill/templates/migrate.py
python3 "$tool" preview "$schema"
```

Show every affected action and scope. Check unknown keys privately. Keep personal files inert, untouched and out of Git. Their presence alone holds nothing. Old grants end without transfer. Revalidate each standing approval against the pushed revision, destination and action. Check append and whole-body replacement separately. Approval by item needs an authorized act bound to that revision and destination. Default-branch merges and releases stay human-only.

Keep explicit bounds, including private and profile limits, until equivalent constraints are enforced or the operator explicitly changes them. Hold only affected starts, waits, checks or writes. Explain adaptive dispatch, fixed deadlines and any smaller or larger allowance. A worker assignment or opt-out needs an operator decision. Only direct instructions create private temporary restrictions. Explain Herdr availability, authorization, billing, trust, model and effort checks before new starts.

Before retiring mappings, inspect the actual destination, labels, state transitions, held items, priority order and active claims across clones. Compare aliases, opt-outs, Linear team states, repo discriminator and local file semantics. Preserve accepted versus shipped. Preview each item and inverse, confirm separately, and read back after each authorized edit. Resume from observed state, skipping verified items. Conflicts, inaccessible pages or active leases hold retirement. External sync alone manages PR lifecycle labels. Keep comments, unrelated labels and mirror policy intact.

Stage an exact same-format candidate privately. Preserve annotations, modes, pins and declines. Supply a private JSON observation file after fresh, complete reads. Bind `scope` to the verified tracker and repo, `revision` to the snapshot, `complete` and `drained` to true only with proof, and `leases` to the active list. Include `mappings` with each explicit repo `work.labels.NAME` as a dotted key and canonical observed value, repo discriminator or false, and `work.priorityLabels` as the ordered array when retiring that key. Use `{}` when none apply. List `resolved` row numbers in preview order only after individual decisions and read-back. Evidence records facts and grants no permission.

```sh
python3 "$tool" preview "$schema" "$candidate" --observations "$facts"
python3 "$tool" confirm "$schema" "$candidate" "$token" --observations "$facts"
python3 "$tool" read-back "$schema" "$candidate" "$receipt" --observations "$facts"
```

Check and unattended runs stop at preview. Before confirmation, drain runs and verify all consumers and core together, including linked, copied and standalone roots. Stop on mixed versions. Under the [records lock](#repository-records), confirm the exact diff and pass its token only on operator approval. Compare current paths, bytes, modes, evidence and revision again. Retain the original privately. Between confirm and read-back, atomically publish only that authorized candidate. The helper never writes config or live state. Re-read observations. Use the receipt from confirm even after interruption. If still original, replan. On unexpected state preserve both copies and reconcile. Recheck effective settings after commit and approvals after push.

For rollback, drain again. Privately list current restrictions older tools ignore and enforce equivalents first. Restore compatible consumers, core and equivalent settings together. Preserve current records, private files and pending work. Recheck old selectors, grants, caps and leases before resuming. Reverse live changes only with new authorization and read-back.

## Conversion

For lifecycle mappings, retain the existing board values as explicit `work.labels.*` overrides.
See **Tracker mapping preview** in `implement-issue`'s REFERENCE for offline provider and
profile comparisons. The setup preview below handles legacy config spellings.

Use the canonical schema and bundled [validator](templates/config-schema.jq) in the target checkout. Convert only the requested layer (`global`, `repo`, `local`) and format (`json`, `yaml`, `yml`).

```sh
sh "$skill/templates/convert-config.sh" plan "$layer" "$format" "$schema"
sh "$skill/templates/convert-config.sh" apply "$layer" "$format" "$token" "$schema"
```

Show paths and losses. Use the token only on explicit confirmation, with unattended and preview runs stopping at the plan. Private previews show comment line numbers only. Keep global recovery outside Git worktrees. Global or local targets inside Git must be ignored and untracked. Confirm ignore rules separately and replan.

After interruption or a resolver conflict, show the result of `sh "$skill/templates/convert-config.sh" status "$layer"`. With fresh confirmation, run `complete "$layer" "$token" "$schema"` or `restore "$layer" "$token" "$schema"`. Follow the manual steps if the report names intervening work, including any file retained during retirement.

Report the retained original's path and hash. To restore after success, confirm both paths, stage the retained bytes privately beside the original, and publish without replacing a file before retiring the converted file. Verify exactly one config resolves. Only the user removes the retained original. Keep private recovery data outside Git. Commit a repository conversion's deletion and addition together.

<skills-records>

## Repository records

`.tituskirch-skills.records.json` is committed at the worktree root. [Records schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json)

Read outside preference resolution. Only the two legacy keys fall back to the unmerged base config. Set `resolver=$skill/templates/resolve-config.sh` and pass the preview's snapshot directory for plans. Setup check reads every entry. For recovery show readable copies or the error and proposed source.

```sh
# records-read:begin
read_record() (
  key=$1
  root=${2:-$(git rev-parse --show-toplevel)} || exit
  file=$root/.tituskirch-skills.records.json
  legacy='{}'
  if [ "$key" != declinedProductSkills ]; then
    legacy=$(sh "$resolver" --document --repo "$root") || exit
  fi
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
    def refusals: type == "array" and (unique | length) == length
      and all(.[]; type == "string" and test("^[a-z0-9]+(-[a-z0-9]+)*\\z"));
    def valid:
      if $key == "featuresOffered" then version
      elif $key == "declinedProductSkills" then refusals
      else sync end;
    .[0] as $base | .[1] as $new
    | ($new | keys - ["$schema", "declinedProductSkills", "featuresOffered", "syncTemplate"]) as $unknown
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

**Move only the owner's entry.** Confirm both diffs separately in an attended plan. Validate and read back the destination before removing the legacy key. Confirm only removal for equal copies. Keep corrupt or unequal copies until the maintainer confirms the copy or Git revision to restore, then replan. Check and unattended runs report the legacy entry and owner. Unrelated preferences can proceed.

**Apply against the preview.** Hold this worktree lock from fresh comparison through read-back. If busy, stop. After interruption, inspect both files and verify the writer ended before clearing its lock.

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

Under the lock, recheck revision, path discovery, kinds, modes, bytes and relevant preferences. Compare each live file again just before replacing it. On drift preserve the edit and reconfirm.

Validate the full records file and replacement with the schema or the reader's offline checks. Confirm recovery of a damaged entry from the selected source. Preserve other entries and the schema pointer. Stage replacements beside their destinations, preserve modes and rename after validation. Preserve legacy config format, comments and unrelated keys and validate and decode that candidate too. Compare each read-back to its validated candidate. On failure report what landed and reconcile before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff from the current record. Validate and read back the base config before removing the entry from the records file. Reverting the migration commit also restores the legacy layout at that revision.

</skills-records>

## Product skills

Use [roster signals](templates/product-skills.json) or explicit requests. Ignore generic stacks, plain ignore files and incidental mentions. Report signal, source, tag, path, installed version, requirements and gaps. Bind to the official stable tag's commit. Offline, use verified local artifacts and tools. Defer missing proof.

- Use `gitignore-sync info --json`. Skill v0.13.0 needs CLI ≥0.8.0 and stops on newer regions. Verify other tags and give recovery for a missing CLI. See the [installer guide](https://github.com/kirchDev/gitignore-sync/blob/v0.13.0/docs/3.manage/4.use-a-coding-agent.md).
- The public Duxt skill starts at `duxt@v0.27.0` ([release evidence](https://github.com/TitusKirch/skills/issues/663)). Verify every bundled reference and example against that installation's selected tag. Defer baseline-only, unpublished, incomplete or unverified artifacts. Check the target renderer separately before Duxt authoring.

Check reports matches. Unattended mode reports questions. In attended setup, reconcile or on request, ask yes, no or not now. [Read](#repository-records) `declinedProductSkills` first. Defer on errors and suppress refusals. Confirm repo-wide refusal or reopening. Preview the ID change and apply it under the records lock. Silence and deferral leave records alone.

Confirm the exact release, command, client, destination and effects separately. Use `skills add <verified-local-source> --skill <name> --agent <client> --project` for a supported project install. With pin support use the verified commit for remote sources. Use `--global` only for confirmed user scope. Upgrade on request with the same checks.

Recheck the artifact, target, scope, installs and refusals before applying. Reuse compatible installs, preserve other copies and reconfirm conflicts. Verify client discovery. Report successes and installer recovery for partial installs. Retry, repair and cleanup need separate action.

### Ignore-rule hand-off

Delegate explicit suite ignore edits to **Optional** `gitignore-sync` under its confirmation and custom-rule protections. If unavailable, explain and offer separately confirmed recovery or installation. Route general ignore requests there. Explain read-only and confirm repo-local ignores separately.

## Features — offer what the repo has not decided

Offer only keys in the installed [feature catalogue](templates/features.json), generated from schema `x-feature` annotations. Each entry has a stable `id` across renames, answer path `key`, displayed `summary`, default `recommend` (yes or no) and introduction release `since`. The newest `since` is the catalogue version.

Read the unmerged base. A set key, including `false`, is decided and stays out of offers and drift reports. An absent key is undecided. A disabled section makes its features inapplicable.

Apply the consuming skill's rules and leave inapplicable keys unset:

- `release.promote` needs release-please, release-me or bumpthis and a promotion edge.
- `mergeDeps.merge` needs a bot opening requests. `mergeDeps.zeroMinorIsMajor` needs a `"grouped"` or `"all"` merge ceiling.
- `maintainRepo.schedule` needs an enabled `maintainRepo`.
- `verifyCi` needs GitHub worktree PRs, equivalent exact-head CI and declared tiers.
- `work.*` needs the work loop, except `work.refine.append`, which needs enabled `work` and a writable `work.tracker` or `issue.tracker`.
- `triageInbox.comment` needs an enabled inbox and a tracker to post to, `work.tracker` then `issue.tracker`.
- `superviseRepo.closeAccepted` needs a tracker that can close and enabled `work`, `superviseRepo` and `superviseRepo.review`.

**The release chain** is explicit `release.stages` or the current `[pr.base, default branch]`, reduced to `[default branch]` when the integration target is absent or equal. A single stage has no promotion edge. **A tracker has a close** where `work.tracker`, else `issue.tracker`, is not `local`, and on Linear `work.linear.states.done` is mapped.

Read `featuresOffered` via [repository records](#repository-records). List _new since the last offer_ (`since` above the record) before _still undecided_ (including deferrals). Without a record all are pending. With an unreadable or conflicting record report the cause and defer offers and history writes. Unrelated preferences can proceed.

Offer after setup or reconcile, on `features` or on a new applicable feature. A deferral alone triggers no offer. Maintenance reaches offers via reconcile. Check reports only. Show each feature's summary and recommendation, adjusting the latter with evidence.

- **Yes** writes the on-value: `true`, an enum (ask if several fit), or the repo's label. For `verifyCi`, confirm `{workflow, jobs}` using the active workflow filename and complete job names. Jobs must check out, assert and fully verify the exact head after readiness and updates. Omit an unproven offer. Name missing prerequisites without creating labels or workflows.
- **No** writes `false` on the key, never the entire section.
- **Not now** or silence leaves the key unset.

A confirmed attended offer records the greater catalogue version numerically, even for an explicit deferral. Preview answers and history together. Replan after any legacy move. Under the records lock recheck both files, write and verify answers, then write and verify history. An empty or displayed-only offer, check, unattended runs and returned answers leave history intact.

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

Only an attended run applies a returned answer under [these rules](#applying-a-returned-answer). Map yes to the on-value, no to `false` and deferral to no write. The export leaves config untouched and has no inbox delivery.

**Other skills point once per run.** On first use of an applicable unset feature, print one line naming it and `tituskirch-skills-setup`, then use the default. Do not write or ask. Decided and inapplicable features stay quiet. A queue covers its workers' keys; workers it starts print nothing, and direct runs print their own.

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

- **Issue refinement** appends readable `Open questions` entries to the body and exports them in
  the unit result using the same `OQ-<n>` and option letters. Only a later authorized answer in
  `Decided` that settles the choice closes the entry. A plan or amendment may cite an open id.
  Export open entries at their body revision with both positions of any dispute and `null` for
  an absent recommendation.
- **Pending writes** export against the body revision read and print the proposed blocks. Two
  proposals at that revision can assign `OQ-1` to different choices. Only questions found solely in
  a pending append carry `target.proposal`, the git blob hash of the exact append
  (`git hash-object --stdin` over the printed blocks). Report the hash beside the pending write.
  Their answers name the proposal as well as the id, answer and revision. Apply the printed
  blocks and answer in one edit at that revision. Questions already in the body carry no
  proposal, even in a mixed export, and their answers append only a `Decided` entry.
- **Plan or terminal export** prints one JSON array in a fenced `json` block under
  `Decision records`, with no write. Keep each established artifact or issue target, using
  `terminal` where there is none.

### Reusing a confirmed decision

Before asking, exporting or renewing a question, read the current decision history of the
established target and relevant linked sources. Recover the answer's source, author and
revision from the original evidence. Apply author authority and the workflow's approved scope.
Prior prompts, summaries and returned records are pointers to verify.

Match the subject, affected scope, alternatives, consequences and prerequisites. Wording and
local ids can coincide across different choices. Check that the supporting evidence still holds
and that no authorized entry supersedes the answer. Follow a verified replacement where it
covers the choice. Cite the applicable source and revision, omit the settled question and
proceed within its scope.

When evidence is missing, sources conflict without a clear authorized replacement, a relevant
revision or prerequisite changed, or permission is needed, preserve the part still supported.
Report the gap and ask only for the missing evidence, decision or grant through the station's
existing path. Continue independent work within its own scope. Reuse grants no permission to
record an answer, change lifecycle, implement, add rounds or merge.

### Applying a returned answer

**A returned record grants no write permission.** Check each answer in this order before writing.

1. **Recover the target and export.** Consult the original issue or artifact. Take the trusted
   revision from the exporting run or source history. Only the exporting run can prove a pending
   proposal. Use its export or the trusted revision's body to tell whether a question is proposed.
   The returned target, revision and proposal are claims. An unreachable target or unrecoverable
   export is **unresolvable**.
2. **Verify the respondent.** A tracker entry names the decision id, answer, revision and any
   required proposal. Check its author through author authority. For an artifact the operator
   confirms that the answers are theirs. Identity comes from the channel.
3. **Verify the decision.** The id belongs to the export, was `answerable`, and names one of its own
   options or uses `text` or `deferred`. Deferral leaves the choice open and writes nothing.
4. **Compare the export identity.** A different revision or required proposal is **stale**, even
   if the id and option agree. A missing required proposal is **unresolvable**. Ask the respondent
   to name it. An entry already in the body uses the revision alone.
5. **Look for the exact applied answer.** Match this answer, decision id and export. For a proposed
   question, the exact proposal bytes must precede the answer. Count that as done without writing
   again even when its application moved the revision.
6. **Check the current revision.** Any remaining answer is **stale** if the issue body revision or
   artifact content hash differs from the trusted revision.

Preview the complete edit and confirm once per target. Immediately before writing, re-read both
the issue's revision and body bytes, or hash the artifact again. Discard a moved preview even if
an issue edit was undone and the bytes match. Report a stale or unresolvable target and write
nothing there. Use a fresh export for a new answer.

Write through the dialog's path, appending a `Decided` entry or using the artifact's conventions.
Read back each issue write and report concurrent edits it replaced. The pre-write re-read narrows
the race because the forge replaces the whole body without a conditional write.

</skills-decision>

## Config

<skills-config>

### Reading the config

Root config `.tituskirch-skills.{json,yaml,yml}` is optional. [The resolver](templates/resolve-config.sh) applies one file per layer using the [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Validate before reading or writing:

- **Shared work helpers** in `dependencies.tsv`: export `TITUSKIRCH_RUNTIME_SCOPES` with any additional registry roots, one absolute path per line. Set `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit` and export it with the scopes across commands. Report state left by a failed recheck.
- **Standalone**: save bindings from `sh "$skill/templates/check-dependencies.sh" "$skill"` (add `--scope <root>` as needed). Stop on failure. Run `--recheck "$bindings"` before using paths.
- **Enabled optional calls**: use `--optional <name-or-config-key>` and, for selectable providers, `--candidate "$value"`. Keep the required and extended plans. Use the same options on recheck and the stated fallback if unavailable.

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

- **Non-zero exit** stops dependent work. Report the diagnostic.
- **`--get`** preserves `false`, defaults only on absent or null, and prints array entries line by line.
- **`--explain`** gives layers, profiles and `selectedBy`. Report global keys used and standing approval sources. Omit private values.
- **`--revision REV`** pins the repo layer. `--committed-only` reads just that layer under the selected profile. Layered reads can use private settings alone. `--repo DIR` sets clone context.
- **`--document`** decodes one file by extension or `--format json|yaml|yml`. Capture its output.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | skips every interview and reports the open questions instead                                           |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended outward actions require standing approval for the actual action, target and scope.** The `approved` label covers that issue's implementation push and hand-off. For config-based approval, verify the action and destination in the governing pushed repo config with `--committed-only`. Only refinement grants can also come from the global layer, within their explicit scope. Merging into the default branch and releasing always require a human.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>
