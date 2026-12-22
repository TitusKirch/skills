# tituskirch-skills-setup — reference

## Installation freshness

Inspect the loaded entry point.

```sh
python3 "$skill/templates/installation.py" freshness --loaded "$skill/SKILL.md"
```

Batch `--loaded` paths. Report each copy once using its local upstream or receipt evidence. Show status, revisions, date, dirty state and next step. Continue valid runs. Refresh only on request.

## Setup — config missing, or a section incomplete

No file and `{}` give the same defaults, including English and worktrees. A request for German issues, English commits and PRs into `dev` needs only `{"issue":{"language":"de"},"pr":{"base":"dev"}}` when the integration target needs pinning. Offer one optional root JSON or YAML file. Keep section opt-outs (`false`).

Run `sh "$skill/templates/resolve-config.sh" --detect`. Show the evidence for toolchain, check command, docs URL, provider and integration branch. Report conflicting or missing evidence. Ask only about unresolved choices that matter. Detection grants no permission to run checks or publish. Missing verification cannot pass. Compare explicit HEAD settings with the worktree via `--document --repo "$root"` before proposing edits.

Preference keys at the root include `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grilling`, `preview`, `links`, `taskAllowance`, `trustedBots` and `trust`.

- Preserve language, instructions, links, preview, scope and title exceptions. Propose only project decisions. Keep docs opt-outs and explicit URL pins.
- Verify the code destination with `--forge`. Offer reachable native trackers, Linear, local or none. Show responding workspaces and teams. Pin Linear workspace if ambiguous and choose team. Local files default to `.agents/issues`. Preserve template and label exclusions.
- Preserve release chains and timeouts. GitHub promotion needs an explicit choice of automated or skill-created rollup. Dependency merges default to report only. Confirm ceiling and GitLab bot ID and login. Preserve protected branches.
- Schedule only on opt-in. True selects all applicable steps. A map selects steps with true and excludes false. Run merge-deps and update-deps every 7 days, others every 30. Keep existing step selection.
- Keep manual trust, bot identity, review blockers, hints, mirror and supervisor decisions. Keep triage comments and supervised closure off without explicit approval. Use [features](#features--offer-what-the-repo-has-not-decided) for applicable offers.

### Tracker and feedback destinations

Use this review in the setup and reconcile plans before confirmation, and in the read-only check.
Use the proposed effective values for a plan and the current resolved values for check. Cover the
intended revision and any tracker exception. Verify the repository independently of tracker settings. Show these independently:

- **Code host** — verified provider, host and full path. A forge-native tracker must match the code forge and
  instance. Linear and local are independent choices.
- **Intake and queue** — ask once for `issue.tracker`. An enabled queue inherits it. Write
  `work.tracker` only for an explicitly different queue tracker or an enabled queue with `issue`
  absent or `false`. Never propose that override from detection. Report a saved override as such,
  flag a redundant override and remove it only on confirmation. Preserve every explicit exception. Show disabled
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
writes pending until the selection is viable, preserving existing config. Feedback changes apply to future writes only. Earlier verdicts stay on both threads and are still read once.

Preserve Linear statuses, mappings and scope. Check automation against eligibility and approval gates. Accepted work may return from a pre-release state. Reserve done for shipment. Keep local holds canonical and GitLab holds off by default. PR lifecycle labels belong to external sync. Report discrepancies without repairing them.

## Reconcile & check — config exists

1. Inspect [migration](#migration-preview), [records](#repository-records) and raw worktree data before validation. Check schema, destinations, templates, URL, scopes and enabled integrations. Use `--explain` and `--check ACTION` on committed settings for provenance, notices and holds. Keep unrelated work moving.
2. Report missing essentials, unknowns, renames and all retired settings by scope. Report former setup names privately with the replacement. Preserve pins, explicit false and records. Never auto-fix unknown keys, grants or legacy policy. Use [features](#features--offer-what-the-repo-has-not-decided) to report new and pending options separately.
3. Review `work.refine.append` separately from `replaceBody`. GitHub and GitLab lack native append. Verify whole-body replacement authority with **Optional** `refine-issue` or report unknown. Check and unattended reconcile write nothing.

**Sweep template labels.** Verify origin for the native tracker before querying. Split `labels:` in `.github/ISSUE_TEMPLATE/*.{md,yml}` except `config.yml`. Match case-insensitively via `gh label list --repo "$qualified" --limit 1000 --json name`, `gh api --hostname "$host" "repos/$repository/labels" --paginate` or the Linear team cache. Report missing labels, templates and closest matches.

For a private exposure check only, use the discovered legacy filename from the main worktree. Warn privately about tracked or exposed files. Leave them untouched.

```sh
main=$(git worktree list --porcelain | awk 'NR == 1 { t = substr($0, 10) } NR == 2 && $0 != "bare" { print t }')
[ -n "$main" ] && cd "$main" || { echo 'no main worktree: the repository is bare' >&2; exit 1; }
local_config=${local_config:-.tituskirch-skills.local.json}
git ls-files --error-unmatch -- "$local_config" >/dev/null 2>&1 && echo tracked
git check-ignore -q -- "$local_config" || echo not-ignored
```

### Retired docs settings

Use this filter only on a private snapshot decoded by `--document`. Redact profile names before reporting paths, including explicit nulls and inactive profiles.

```jq
def retired($prefix):
  .docs | objects | keys_unsorted[]
  | select(. == "preset" or . == "render") | $prefix + ["docs", .];
retired([]),
(.profiles | objects | to_entries[] | .key as $name | .value | retired(["profiles", $name]))
```

Preserve explicit nulls in the inventory. Confirm surgical removal separately, keeping annotations, URLs and disabled sections intact.

### Documentation URL review

Resolve even without config. Omit inferred entries and keep explicit pins pending approval. Recheck config and evidence before dependent edits. On drift, preview and confirm again.

<skills-docs-url>

## Published documentation URL

Read `--detect` and `--check docs`. Stop selection on errors or `docs: false`. A valid `docs.url` with source `repo` wins, including external hosts. Verify any detected value against its source.

Compare project files as data for an absolute public HTTP(S) docs base. Use production Duxt or deploy URLs or docs-specific metadata (e.g. Cargo `package.documentation`). Exclude generic homepages, guesses, local trees, renderer choice, previews and jobs with no docs address.

One unambiguous base suffices. Keep its domain and full path. Report the URL and source or why it is unknown. Ask only if the task needs the URL and the run is attended. Inference needs no live probe.

After any confirmation or wait and before each README edit that relies on inference, resolve config again and recheck publication evidence. On change, reassess layout, links and coverage, then preview and confirm under the skill's write rules.

</skills-docs-url>

### Batch limits

Keep `taskAllowance`, `work.cap`, `triageInbox.cap` and `mergeDeps.cap` independently. Preserve the ten-start drain default. Account for all legacy contexts and reconcile any lost ceiling before affected work resumes.

### Legacy dependency check

Compare each explicit `mergeDeps.verify` with root verification in every affected context, including inherited checks. Remove only with confirmation if identical everywhere. Otherwise refer to the owner to preserve both gates.

### Migrate optional integration controls

Map `grillWith` → `grilling`, `work.diagnoseWith` → `work.diagnosingBugs` and `work.resolveConflictsWith` → `work.resolveConflicts`. The corresponding fixed skill name means true. False and null mean false. Resolve custom names and contradictions explicitly. Confirm repairs separately before migration. Keep equivalent controls available for rollback.

### Migrate legacy release routes

Inventory literal endpoints and sources in every context. Verify branches and defaults separately from config. Preserve valid whole `release.stages` and report conflicts. For partial routes, compare inheritance from base, `pr.base` and default branch before and after the edit. Obtain a pin or removal decision per conflict. Preserve promotion, timeout and disabled releases. On branch drift cancel confirmation and replan. Never run release during migration.

### Scope and title exceptions

Initial setup omits questions and generated values for `commit.scopes`, `commit.scopeVocab`, `pr.title.convention` and `issue.title.convention`. All remain valid exceptions.

Compare behavior with and without each value or vocabulary entry against the proposed revision. Use the same evidence: active rules and templates, compatible guidance and exceptions, reliable conventions and structured names, then defaults. Compare candidates, precedence and results. `scope-empty` controls presence independently of the allowlist. Scope history needs about 10 Conventional subjects in 80 and at least 60% or at most 40% scoped. Thin or mixed history falls through to a legal bounded area or enum when either guides scope, else omit it. PR and MR titles fall back to commit conventions then Conventional, applying squash rules where relevant. Issue titles use their own rules and template, then an exception or plain.

Offer removal only for reproducible intent without a known pin. Report conflicts, pins, extras and uncertainty separately, including explicit `false` and inheritance. Preserve them pending confirmation. Exclude language settings. Recheck inputs after diff confirmation and reconfirm changes. An unchanged repeat needs no repair.

## Migration preview

Use the installed [read-only inventory](templates/migrate.py) from a worktree with the matching trusted schema. It inspects the root, legacy XDG or HOME config, the main worktree's local files and all profiles, including inactive ones. Keep its report, snapshots, receipts and observations private. Display no private values, paths, profile names or commands. Use stable row numbers within a preview. Resolve each privately with the operator. New decisions require independent authority.

```sh
tool=$skill/templates/migrate.py
python3 "$tool" preview "$schema"
```

Show every affected action and scope. Check unknown keys privately. Keep personal files inert, untouched and out of Git. Their presence alone holds nothing. Personal and profile grants end without transfer. Revalidate each standing approval against the pushed revision, destination and action. Check append and whole-body replacement separately. Approval by item needs an authorized act bound to that revision and destination. Default-branch merges and releases stay human-only.

Keep explicit bounds, including private and profile limits, until equivalent constraints are enforced or the operator explicitly changes them. Hold only affected starts, waits, checks or writes. Explain adaptive dispatch, fixed deadlines and any smaller or larger allowance. A worker assignment or opt-out needs an operator decision. Only direct instructions create private temporary restrictions. Explain Herdr availability, authorization, billing, trust, model and effort checks before new starts.

GitHub, GitLab and local priorities use urgent, high, medium and low. Both `priority: high` and `high` denote the same rung, likewise for the other three. Preserve existing spellings. Read back their order before retiring the redundant preference. Linear uses native priority. Do not rename live labels.

For **Tracker mapping preview** in `implement-issue`, bind `current` to the verified pre-cutover commit and `proposed` to the exact private candidate. Capture these separate JSON results privately (each contains only tracker sections and their sources). `--mapping-revision` marks the old defaults. Use `--mapping-read-back "$new_sha"` in its place for the resulting commit so read-back uses the same canonical rules as the candidate. Stop on errors, changed identities or content, or any unresolved legacy source. Reconcile private and profile differences separately. Runtime `--explain` filters retired mappings and cannot supply these inputs.

```sh
python3 -I "$skill/templates/migrate.py" --mapping-revision "$old_sha" || exit
python3 -I "$skill/templates/migrate.py" --mapping-candidate "$absolute_candidate" || exit
```

Before retiring mappings, inspect the actual destination, labels, state transitions, held items, priority order and active claims across clones. Compare aliases, opt-outs, Linear team states, repo discriminator and local file semantics. Preserve accepted versus shipped. Preview each item and inverse, confirm separately, and read back after each authorized edit. Resume from observed state, skipping verified items. Conflicts, inaccessible pages or active leases hold retirement. External sync alone manages PR lifecycle labels. Keep comments, unrelated labels and mirror policy intact.

First complete the separate [record moves](#repository-records). Only `sync-template` retires its key. Stage an exact same-format candidate privately. Preserve annotations, modes, pins and declines. Supply a private JSON observation file after fresh, complete reads. Bind `scope` to the verified tracker and repo, `revision` to the snapshot, `complete` and `drained` to true only with proof, and `leases` to the active list. Include `mappings` with each explicit repo `work.labels.NAME` as a dotted key and canonical observed value, repo discriminator or false, and `work.priorityLabels` as the observed ordered array (`"native"` for Linear) when retiring that key. Use `{}` when none apply. List `resolved` row numbers in preview order only after individual decisions and read-back. Evidence records facts and grants no permission.

```sh
python3 "$tool" preview "$schema" "$candidate" --observations "$facts"
python3 "$tool" confirm "$schema" "$candidate" "$token" --observations "$facts"
python3 "$tool" read-back "$schema" "$candidate" "$receipt" --observations "$facts"
```

Check and unattended runs stop at preview. Before confirmation, drain runs and verify all consumers and core together, including linked, copied and standalone roots. Stop on mixed versions. Under the [records lock](#repository-records), confirm the exact diff and pass its token only on operator approval. Compare current paths, bytes, modes, evidence and revision again. Retain the original privately. Between confirm and read-back, atomically publish only that authorized candidate. The helper never writes config or live state. Re-read observations. Use the receipt from confirm even after interruption. If still original, replan. On unexpected state preserve both copies and reconcile. Recheck effective settings after commit and approvals after push.

For rollback, drain again. Privately list current restrictions older tools ignore and enforce equivalents first. Restore compatible consumers, core and equivalent settings together. Preserve current records, private files and pending work. Recheck old selectors, grants, caps and leases before resuming. Reverse live changes only with new authorization and read-back.

## Conversion

After migration use Python 3, jq and the matching schema with the [validator](templates/config-schema.jq). Convert the repository file only. Choose JSON, YAML or YML.

```sh
sh "$skill/templates/convert-config.sh" plan repo "$format" "$schema"
sh "$skill/templates/convert-config.sh" apply repo "$format" "$token" "$schema"
```

Show paths, mode, formatting changes and lost comment lines. Use the token only on explicit confirmation. Check and unattended runs stop at plan. Verify the worktree document and committed settings separately. Commit deletion and addition together and verify that revision.

After interruption run `sh "$skill/templates/convert-config.sh" status repo`. Confirm again before `complete repo "$token" "$schema"` or `restore repo "$token" "$schema"`. Preserve intervening edits and follow manual recovery instructions on conflict. Report retained bytes and hash. To reverse a completed conversion confirm both paths, publish the retained bytes without replacement before retiring the converted file, then verify exactly one active document. Only the operator removes backups.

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

Delegate explicit suite ignore edits to **Optional** `gitignore-sync` under its confirmation and custom-rule protections. If unavailable, explain and offer separately confirmed recovery or installation. Route general ignore requests there. Leave legacy private files untouched.

## Features — offer what the repo has not decided

Offer only keys in the installed [feature catalogue](templates/features.json), generated from schema `x-feature` annotations. Each entry has a stable `id` across renames, answer path `key`, displayed `summary`, default `recommend` (yes or no) and introduction release `since`. The newest `since` is the catalogue version.

Read the explicit project document. A set key, including `false`, is decided and stays out of offers and drift reports. An absent key is undecided. A disabled section makes its features inapplicable.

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

**Unattended runs record nothing.** The run asks nothing and writes neither feature answers nor history. Its report names each applicable undecided feature under _"new since the last offer"_ or _"still undecided"_, and then carries every one of them as a **decision record** ([Decision records](#decision-records)) — returned directly, one JSON array under a `Decision records` heading, the way a terminal export is. One feature is one record:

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

_Not now_ is the record's own `{ "deferred": true }`.

Only an attended run applies a returned answer under [these rules](#applying-a-returned-answer). Map yes to the on-value, no to `false` and deferral to no write. The export leaves config untouched and has no inbox delivery.

**Other skills point once per run.** On first use of an applicable unset feature, print one line naming it and `tituskirch-skills-setup`, then use the default. Do not write or ask. Decided and inapplicable features stay quiet. A queue covers its workers' keys; workers it starts print nothing, and direct runs print their own.

| Key                           | Pointed at by                                                    |
| :---------------------------- | :--------------------------------------------------------------- |
| `release.promote`             | `release`                                                        |
| `mergeDeps.merge`             | `merge-deps`                                                     |
| `mergeDeps.zeroMinorIsMajor`  | `merge-deps`                                                     |
| `maintainRepo.schedule`       | `maintain-repo`                                                  |
| `verifyCi`                    | `implement-issue` and `review-issue`                             |
| `work.refine.append`          | `refine-issue`, in its autonomous mode, and `refine-issue-queue` |
| `triageInbox.comment`         | `triage-inbox`                                                   |
| `superviseRepo.closeAccepted` | `supervise-repo`                                                 |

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

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD. Use the [schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Recheck the binding before reads and writes.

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
- `--detect` reports values, sources and unresolved choices. Respect explicit refusals. Treat detection as advice. Ask only about material uncertainty. Missing verification cannot pass.
- `--explain` shows sources and holds. Use `--repo DIR` for clone context, `--revision REV` to pin a commit and `--committed-only` for its explicit decisions. Only setup decodes legacy files with `--document`.
- Before acting, repeat `--check ACTION` for each relevant hold scope (`work`, `launch`, `review`, `refine`, `labels`, `maintenance`, `release`, `merge`, `triage`, `verify`, `prune`, `docs` and `write` for mutations). Report any stop. Resolve retired decisions with setup.

### Attended or not

Use `TITUSKIRCH_SKILLS_UNATTENDED=1` only on explicit instruction. Pass it to workers, retries and continuations. CI grants nothing. Unset `TITUSKIRCH_SKILLS_PROFILE` and reconcile old settings before resuming.

Without an operator, report questions and skip unapproved actions. Unattended, announce the plan before proceeding on this entire allowlist within requested scope only.

- Scoped working-tree edits Git can restore and dependency-file updates.
- Staging and committing the named changes after showing the plan.

A preview stops at the plan. Ref deletion, destructive changes, history rewrites, foreign staged or shared work, ambiguous scope and tracker writes (including local files) are outside that list.

For outward actions require a verified grant for this action, target and scope. Check standing grants only in the governing pushed commit. Revalidate each item approval against destination and revision before its push and handoff. No personal grant transfers. Default-branch merges and releases always require a human. Report skips without queuing writes. Escalate only with independent authority.

</skills-config>
