# tituskirch-skills-setup — reference

## Installation freshness

Inspect the loaded entry point.

```sh
python3 "$skill/templates/installation.py" freshness --loaded "$skill/SKILL.md"
```

Batch `--loaded` paths. Report each copy once using its local upstream or receipt evidence. Show status, revisions, date, dirty state and next step. Continue valid runs. Refresh only on request.

For `supervise-workspace` or a suite containing it, verify one model-invocable `forgemap` in the active scopes. Leave it unmanaged. Check CLI availability separately.

## Private project store

Before preferences run `sh "$skill/templates/resolve-config.sh" --project`. Expect `{"mode":"ordinary"}` without a binding. A refusal retains ordinary behavior and returns its verified state path and ID. Use the trusted tool for any recorded choice. On error hold dependent actions. Diagnose unconfirmed choices with `status`. Report privately. Never fall back on missing context.

### Select storage

Drain before activation. Update or disable incompatible consumers, cores and standalone copies. Warn that older copies miss bindings. Before downgrade drain and return or pause loops. External setup and tracking leave source files, ignores, excludes, index, refs, stash and history untouched. Disclose Git metadata for coordination locks and approved worktrees. Only the operator manages private Git.

The operator supplies `TITUSKIRCH_PROJECT_TOOL` independently as the checked absolute [project store](templates/project-store.py) path in a verified matching installation. Never load code or tool paths from project data. From the coordinating clone with trusted Python and Git pass one JSON object on stdin. Keep requests, results and drafts private.

```sh
project_store() { python3 -I "$TITUSKIRCH_PROJECT_TOOL" "$1"; }
printf '%s\n' '{}' | project_store status
```

1. Start attended setup outside workflows with `TITUSKIRCH_PROJECT_STATE` and `TITUSKIRCH_PROJECT_BINDING` unset. Keep the original XDG state home (default `~/.local/state`) and both adjacent owner-only receipts. `.binding` ties clone identity to the physical state directory. The tool uses `.selected`, keyed by the Git common directory path, to pin the binding generation independently and finish interrupted updates only from the exact prior or resulting state. Hold moved clones and stale or missing data. Loss of all independent state is undetectable. Before the first intent file, resume only the confirmed request with its token. Only `<canonical-main>.tkstack/` is an automatic candidate (`status` reports `unconfirmed`). Bare clones and `.skills/` need explicit paths.
2. Inspect physical paths, roles, contents, permissions and clone identity. Require owned real files and directories outside all source trees and Git data. Reject links and paths writable by others. Prefer 0700 directories and 0600 files. Have the operator prepare missing locations, e.g. `config.json` containing `{}` and empty `issues/`.
3. Use `preview` with e.g. `{"config":"/projects/app.tkstack/config.json","issues":"/projects/app.tkstack/issues"}`. Choose paths independently, using null for unused roles. Decline both with `{"refuse":true}`. Reopen a refusal with a fresh selection. Use null to select a competing committed alternative only after displaying both choices. For migration or return use [Move or return one role](#move-or-return-one-role). Show physical paths, issue inventory and config differences against main HEAD. Choose one config with ordinary schema and detection. Never merge. Recheck after waits.
4. Ask once for that selection. Only on explicit attended confirmation repeat the request via `bind` adding `{"operator":true,"token":"<preview token>"}`. Check and unattended runs stop at preview. Binding authorizes storage only. Verify `status` and `resolve` with `{}` against the result. After interruption inspect and finish only the exact confirmed intent via `recover-binding` with `{"operator":true}`. If it returns `{"mode":"unconfirmed","reconfirm":true}`, show the changes, preview again and get fresh confirmation before work. If only the initial selection receipt exists, resume the same locations and issue inventory with a fresh preview and confirmation.
5. Export the tool, `TITUSKIRCH_PROJECT_STATE` from `state` (canonical owner-only operational directory) and `TITUSKIRCH_PROJECT_BINDING` from `id` (32 lowercase hex digits) to every worker for a recorded choice, including refusal, across trees, restarts and retries. Keep them out of project processes. Repeat installation checks and `resolve` before work and writes, with `{"worker":true}` for workers. Match mode, identity, `main`, nullable `config` and `issues`, and `records`. Hold changed, missing, copied or foreign state, markers and paths for reconciliation. Never replace an active tracker by rebinding.

Location never selects a tracker. Require one directory for local intake and work. Hold conflicting `local.dir` values, unbound outside writes or external config selecting local without confirmed issues. Never create a checkout fallback. Check selected config, caller HEAD, main HEAD and pushed policy (`--committed-only --revision "$verified_pushed_sha"`) independently. Any refusal wins. Check `work` and the relevant `work.labels` opt-outs at both ends of a transition. A disabled `needsTriage` keeps that marker in place. Private settings may restrict, never grant trust, bot status, outward actions, merge or release.

### External setup and records

Skip checkout writers, ordinary migration apply, conversion, project installs and ignore edits throughout external mode. Preview preference edits only for an explicitly selected external config. Have the operator confirm and edit that file privately. Compare the exact result, validate and repeat `preview` and confirmed `bind` at the new hashes, retaining both roles. Also reconfirm changes to the competing committed config. Re-resolve and replan records after any edit.

Use [repository records](#repository-records) separately for each change, beside external config or in private state for tracker alone. Add or remove the product ID in the full `declinedProductSkills` array. Edit feature answers in config, including explicit false. Record only the eligible offer version as a JSON string in `featuresOffered`.

1. Run `read_record "$key"`. Preview the change against its value, including any inherited default. Confirm separately while attended. Repeat the read and compare the entire result including token.
2. Use `write_private_record "$key" "$token" "$json_value"` with that token. Verify by fresh read. Replan before another write. Hold legacy conflicts. Never change committed records or another owner's key.

### Move or return one role

Only on explicit request. Drain all loops and keep them stopped through readback. Check every linked tree, claim, lock and lease. Reconcile or separately preserve drafts and pending work, including private proposals under the old binding. Keep owner-only evidence outside the checkout. Gaps hold.

1. From the coordinating clone with the original state home and verified tool, unset worker state and binding. Pipe one JSON object to `project_store transfer-preview`. For example, `{"domain":"issues","action":"migrate","source":"/projects/app/.agents/issues","target":"/projects/app.tkstack/issues","evidence":"<private drain record>"}`. Supply actual evidence. Add `preserved` naming separate proof when needed. Use the exact committed main location or active outside selection as source. Bind an older outside location first.
2. Use a separate preview for `config`. Target a new outside file of the same format in an existing owned directory. By default leave records intact at source. Include `"records":true` only to copy the adjacent records file as well. For issues require an empty owned outside directory (its own Git metadata may stay). Never merge populated stores. With only a private tracker, preserve the file at `resolve.records` separately before return. It stays private and drops out of ordinary reads. Copy selected records into the checkout only after separate authorization and verify them there.
3. Inspect source and destination, pending items, bytes, hashes, issue numbers, collisions, source revision, unavailable history and approvals to renew. Resolve conflicts first. For each action after confirmation send that request plus `operator:true` and the fresh preview `token` to `project_store transfer`. After interruption inspect the private receipt, repeat the preview and resume only the exact approved copy. Reconfirm if HEAD moved, retaining the original verified source revision. Reconcile partial or conflicting files privately. Preserve originals.
4. To return, use `action:"stage"` to copy to a separate outside destination without switching. Verify the staged files, then obtain separate authorization for a normal source change. Commit exact copies to the supported main path, checking file, index and HEAD. Preview and confirm `action:"return"` with the same source, target and options plus `repo` naming the absolute main file or issue directory. Only then unbind that role.
5. The old location governs until the binding switches. Verify `status` and `resolve`, compare every hash, inspect the new journal and renew issue authority after a tracker switch. Refresh worker exports. Preserve private receipts, files and history. Remove committed originals only as a separate approved change.

### Private tracker operations

Require confirmed `issues`. Use `list` and `history` with `{}`, then `read` with e.g. `{"number":1}`. Combine the fields below in one object per call. For existing issues include `{"number":1,"expected":"<hash>"}` using the full file `hash` from that read. Pin `revision` for title, body and relations. List but withhold held or unadopted items. Quotes retain provenance. Files, typed states, restores and commits authorize nothing.

For tracker mutations including authorization, recovery and stored link plans add `{"binding":"<id>","run":"<owner run>"}`. Use the verified `worklock.sh` in the work skill's `templates` directory as `$lock`. Check `--optional implement-issue` for `issue` and `--optional refine-issue` for `decide` and setup. Recheck that plan and bind the provider's own runtime per **Reading the config** before using its helper. Hold if unavailable. Start new runs with `run=$(sh "$lock" id) || exit`. Keep applicable drain, tree and station locks, bare issue numbers and no local review lease. Require the same run to own `refine:<number>` for every `refine`, including direct decisions. Acquire the short common lock last via `sh "$lock" acquire store "$run" || exit`. Verify owners, binding, state, hash, holds and policy. Read back before `sh "$lock" release store "$run"` on every exit. Stop on lost ownership. Never reclaim.

- `create` adds e.g. `{"operator":true,"slug":"example","title":"Example","body":"Details","governing":"<verified pushed base SHA>"}` on confirmed preview. Omit `governing` only for local intake without an upstream. Any `issue:false` blocks creation. Explicit local work may continue on existing items. Verify allocation and adoption. Approval remains separate. Operator `hold` adds `{"operator":true,"held":true}` or false to clear.
- Use `plan` with `{"action":"adopt"}` for displayed text to guide refinement, `approve` for adopted work or `adopt-approve` only when both acts are displayed. `revoke` removes both. It alone works while held. Never readopt or reapprove linked work. Reconcile lost authority privately. Show exact effects including pickup, push and PR scope. Plan store grants separately without issue fields via `grant-append`, `grant-replaceBody`, `revoke-append` or `revoke-replaceBody`. Only on explicit operator confirmation repeat via `authorize` adding lock fields and `{"operator":true,"token":"<plan token>"}`. Verify via fresh read or grant plan's `active`. Any intervening binding change invalidates the plan token. Never self-approve. Revoking a live claim removes authority immediately. Only its original owner may release it back to the captured state under the same verified locks and destination. Missing evidence requires reconciliation.
- Approval plans, `check`, refinement claims, `refine`, delivery and review need e.g. `{"destination":{"base":"dev","fetch":{"provider":"github","remote":"origin"},"push":{"provider":"github","remote":"origin"}}}`. For split SSH and API hosts add `target` (e.g. `code.example:8443/group/repo`) alongside `remote` per role. Reverify each role and pushed base independently. Pin approved `revision` from `check`. Repeat with current hash before work, publication and review. Hold any drift.
- Follow the station's local recipe. `transition` adds exact `from` and `to`, e.g. `{"from":null,"to":"refining"}`. Granted `refine` adds `{"mode":"append","body":"New text"}` or separately granted `replaceBody`. Verify adoption and `awaitingApproval`. Require fresh approval. Verified lifecycle, assignee, hold and review writes preserve existing approval.
- For delivery use **Publication proof** in `implement-issue`'s local recipe. `link-plan` checks branch, commit and request proposals. `link` records verified commits, rebase or publication. Read `linkage` and `reconcile` fresh evidence before handoff, review or cleanup. Use private linkage in place of source footers. Keep private details out of source and publications. Feedback stays private unless separately authorized.

For publication supply `{"push":{"source":{},"branch":"fix/example","head":"<full SHA>"}}` filling `source` with the exact `destination.push` object from verified `linkage`. For requests plan `prText` with `title` and `body`. Add `pr` to publication evidence containing the three push fields plus `target` (resolved `destination.fetch`), `number`, `base`, `title`, `body`, `state` (`open` or `merged`) and, on merge, `landed` SHA. Verify against authenticated readback. Include fresh evidence on transitions into and out of `awaitingReview`. Independent reviewers add positive `round` and `feedback`.

**Interruption.** Editors ignoring locks can race replacement. Preserve prior content, outside edits, drafts and pending proposals. New files need exclusive rename support. Preserve any interrupted temporary files privately. For an interrupted issue write take the store lock and use `recover` with binding and run. The before hash means `not-applied`. The after hash completes the journal entry and checkpoint once. Config drift permits only reconciliation of the pinned intent. Confirm any changed config before continuing. For either outcome or `idle`, verify `history` and current files before retry. Hold outside edits and readback mismatches for reconciliation. Missing or older journal evidence means unknown history. Never replay it.

## Setup — config missing, or a section incomplete

No file and `{}` give the same defaults, including English and worktrees. For German issues, English commits and PRs into `dev` use `{"issue":{"language":"de"},"pr":{"base":"dev"}}` if the integration target needs pinning. Offer one optional JSON or YAML file. Keep section opt-outs (`false`).

Run `sh "$skill/templates/resolve-config.sh" --detect`. Show toolchain, check command, docs URL, provider and integration branch evidence and gaps. Ask only about material uncertainty. Detection grants no permission to run checks or publish. Missing verification cannot pass. In ordinary mode compare explicit HEAD settings with the worktree via `--document --repo "$root"` before proposing edits.

Preference keys at the root include `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grilling`, `preview`, `links`, `taskAllowance`, `trustedBots` and `trust`.

- Preserve language, instructions, links, preview, scope and title exceptions. Propose only project decisions. Keep docs opt-outs and explicit URL pins.
- Offer reachable native trackers, Linear, local or none. Only ordinary local storage defaults to `.agents/issues`. Preserve template and label exclusions.
- Preserve release chains and timeouts. GitHub promotion needs an explicit choice of automated or skill-created rollup. Dependency merges default to report only. Confirm ceiling and GitLab bot ID and login. Preserve protected branches.
- Schedule only on opt-in. True selects all applicable steps. A map selects steps with true and excludes false. Run merge-deps and update-deps every 7 days, others every 30. Keep existing step selection.
- Keep manual trust, bot identity, review blockers, hints, mirror and supervisor decisions. Keep triage comments and supervised closure off without explicit approval. Use [features](#features--offer-what-the-repo-has-not-decided) for applicable offers.

### Tracker and feedback destinations

Show proposed effective values before setup or reconcile confirmation and current values on check. Cover the intended revision, exceptions, disabled sections and gaps even if schema validation passes.

- **Code** — verify provider, host and full path independently with `--forge`. Native trackers must match that instance. Linear and local are independent.
- **Intake and queue** — ask once for `issue.tracker`. Enabled queues inherit it. Save `work.tracker` only for explicit differences or an enabled queue with absent or disabled `issue`. Never infer overrides. Identify saved overrides and confirm removal of redundant ones.
- **Lifecycle** — the queue tracker owns the issue and state. Use its approval rules. Ordinary local files retain verdict history. Resolve workspace, team and directory from `work` then `issue`. Show responding Linear workspaces and teams, pin ambiguous workspace and choose team. Check `work.linear.statuses` and `work.labels.repo` even for inherited Linear. Linear worktrees require GitHub regardless of feedback.
- **Feedback** — show explicit `work.feedback` or derive `pr` for `worktree`, `issue` for `branch:<name>`. Save only explicit differences. Private tracker feedback stays private. Otherwise name the queue thread or local file for `issue`, the bound PR/MR for `pr`. Show same-thread plain comment fallback for refused formal reviews and issue fallback for confirmed request absence or incompatible shared-branch `pr`.

Probe actual destinations read-only. Report unsupported combinations and access failures with reasons. Failed access cannot prove absence. Preserve config and hold affected writes until viable. Feedback changes apply prospectively. Read earlier verdicts once across both threads.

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

Keep explicit bounds, including private and profile limits, until equivalent constraints are enforced or the operator explicitly changes them. Hold only affected starts, waits, checks or writes. Explain adaptive dispatch, fixed deadlines and any smaller or larger allowance. A worker assignment or opt-out needs an operator decision. Only direct instructions create private temporary restrictions. Explain T3 Code availability, authorization, billing, trust, model and effort checks before new starts.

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

Ordinarily commit [`.tituskirch-skills.records.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json) at the worktree root. External projects use main HEAD records as per-key defaults. Write only beside external config or, for tracker alone, in private project state. No checkout or Git writes for external records.

Set `resolver=$skill/templates/resolve-config.sh`. Run `read_record KEY [ordinary-snapshot-dir]` from source outside preference resolution. Only legacy keys fall back to the selected unmerged document. Setup check reads every entry. Recheck the loaded installation and tool before use. Before each dependent action repeat the live read and compare with the preview including any private token. Stop on errors or drift, including transfers.

```sh
# records-read:begin
read_record() { project_record "$1" "${2-}"; }
write_private_record() (
  [ "$#" = 3 ] && [ -n "$2" ] || exit 1
  change=$(jq -cn --arg token "$2" --argjson value "$3" '{token:$token,value:$value}') || exit
  project_record "$1" '' "$change"
)
project_record() (
  key=$1
  file=.tituskirch-skills.records.json
  project=$(sh "$resolver" --project) || exit
  mode=$(printf '%s\n' "$project" | jq -ers 'select(length == 1) | .[0].mode') || exit
  case $mode in
    external)
      request=$(printf '%s\n' "$project" | jq -ce --arg key "$key" --argjson change "${3-null}" \
        'select(.id | strings | length > 0) | {id,key:$key} + $change') || exit
      data=$(printf '%s\n' "$request" | python3 -I "$TITUSKIRCH_PROJECT_TOOL" records) || exit
      printf '%s\n' "$data" | jq -es 'length == 1 and (.[0].token | strings | length > 0)' >/dev/null || exit
      ;;
    ordinary)
      [ "$#" = 2 ] || exit 1
      root=${2:-$(git rev-parse --show-toplevel)} || exit
      file=$root/$file
      legacy=
      if [ "$key" != declinedProductSkills ]; then
        legacy=$(sh "$resolver" --document --repo "$root") || exit
      fi
      stored='{}'
      if [ -e "$file" ] || [ -L "$file" ]; then
        [ -f "$file" ] && [ ! -L "$file" ] ||
          { printf '%s: expected a regular file\n' "$file" >&2; exit 1; }
        stored=$(jq -ces 'select(length == 1) | .[0] | objects' "$file") ||
          { printf '%s: unreadable records\n' "$file" >&2; exit 1; }
      fi
      [ -n "$legacy" ] || legacy='{}'
      data=$(printf '%s\n' "$legacy" "$stored" | jq -cs '{legacy:.[0],stored:.[1]}') || exit
      ;;
    *) exit 1 ;;
  esac
  printf '%s\n' "$data" | jq -ce --arg key "$key" --arg file "$file" '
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
    (.legacy | objects) as $base | (.stored | objects) as $new | .token as $token
    | ($new | keys - ["$schema", "declinedProductSkills", "featuresOffered", "syncTemplate"]) as $unknown
    | if $unknown != [] then error("\($file): unknown fields \($unknown)")
      elif ($new | has("$schema") and (.["$schema"] | type != "string"))
      then error("\($file): invalid $schema")
      else . end
    | ($key != "declinedProductSkills" and ($base | has($key))) as $old
    | ($new | has($key)) as $current
    | (if $old and ($base[$key] | valid | not)
      then error("base config: invalid legacy \($key) \($base[$key] | tojson)")
      elif $current and ($new[$key] | valid | not)
      then error("\($file): invalid \($key) \($new[$key] | tojson)")
      elif $old and $current and $base[$key] != $new[$key]
      then error("\($file): \($key) differs: legacy \($base[$key] | tojson), records \($new[$key] | tojson)")
      elif $current then {source: (if $old then "both" else "records" end), value: $new[$key]}
      elif $old then {source: "legacy", value: $base[$key]}
      else {source: "missing", value: null}
      end) + (if $token then {token:$token} else {} end)'
)
# records-read:end
```

**External only.** After separate attended confirmation use `write_private_record KEY TOKEN JSON_VALUE`. Under the project lock the tool checks binding, ownership, token and documents, preserves other keys and atomically replaces and verifies the owner-only file. Never remove source keys.

In both modes change only the owner's entry. Check and unattended runs report legacy keys and owners. Unrelated preferences may proceed. On interruption or collision preserve copies, report what landed and replan. Show readable copies or the error. For corrupt or unequal copies confirm the recovery source or revision with the maintainer.

**Ordinary projects only from here.** Confirm both move diffs separately in an attended plan. Validate and read back the destination before removing the legacy key. For equal copies confirm only removal.

**Apply against the preview.** Hold this worktree lock from fresh comparison through read-back. If busy, stop. After interruption, inspect both files and verify the writer ended before clearing its lock.

```sh
# records-lock:begin
ordinary_records() (
  project=$(sh "$resolver" --project) || exit
  printf '%s\n' "$project" | jq -es 'length == 1 and .[0].mode == "ordinary"' >/dev/null
)
with_records_lock() (
  ordinary_records || exit
  gitdir=$(git rev-parse --absolute-git-dir) || exit
  lock=$gitdir/tituskirch-skills-records.lock
  mkdir -- "$lock" || exit
  trap 'rmdir -- "$lock"' EXIT
  trap 'exit 1' HUP INT TERM
  ordinary_records || exit
  "$@"
)
# records-lock:end
```

Under the lock, recheck revision, path discovery, kinds, modes, bytes and relevant preferences. Compare each live file again just before replacing it. On drift preserve the edit and reconfirm.

Validate full records and replacement via schema or reader. Preserve other entries, schema pointer, modes, legacy format, comments and unrelated keys. Decode and validate config changes too. Stage beside destinations, rename after validation and compare each read-back with its candidate. Reconcile failures before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff from the current record. Validate and read back the base config before removing the entry from the records file. Reverting the migration commit also restores the legacy layout at that revision.

</skills-records>

## Product skills

Use [roster signals](templates/product-skills.json) or explicit requests. Ignore generic stacks, plain ignore files and incidental mentions. Report signal, source, tag, path, installed version, requirements and gaps. Bind to the official stable tag's commit. Offline, use verified local artifacts and tools. Defer missing proof.

- Use `gitignore-sync info --json`. Skill v0.13.0 needs CLI ≥0.8.0 and stops on newer regions. Verify other tags and give recovery for a missing CLI. See the [installer guide](https://github.com/kirchDev/gitignore-sync/blob/v0.13.0/docs/3.manage/4.use-a-coding-agent.md).
- The public Duxt skill starts at `duxt@v0.27.0` ([release evidence](https://github.com/TitusKirch/skills/issues/663)). Verify every bundled reference and example against that installation's selected tag. Defer baseline-only, unpublished, incomplete or unverified artifacts. Check the target renderer separately before Duxt authoring.

Check reports matches. Unattended mode reports questions. In attended setup, reconcile or on request, ask yes, no or not now. [Read](#repository-records) `declinedProductSkills` first. Defer on errors and suppress refusals. Preview and confirm refusal or reopening. Use [private records](#external-setup-and-records) externally, the repo-wide records lock otherwise. Silence and deferral leave records alone.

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

A confirmed attended offer records the greater catalogue version numerically, even for explicit deferral. Preview answers and history together. Replan after any legacy move. Follow [external setup and records](#external-setup-and-records) in external mode. Otherwise under the records lock recheck both files, write and verify answers, then write and verify history. An empty or displayed-only offer, check, unattended runs and returned answers leave history intact.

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

**Version 1** represents one open choice. Refuse unknown versions. Fields may be added.
Removing a field or changing its meaning requires a new version.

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

| Field         | Holds                                                                                                                                         |
| :------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`     | `1`.                                                                                                                                          |
| `id`          | Unique within the set. Keep the same id across exports and never reuse it. Preserve source ids, otherwise use a lowercase slug (`[a-z0-9-]`). |
| `question`    | The decision as the run named it, in the configured language.                                                                                 |
| `options`     | Use stable ids (original letters or ids where supplied) and `text` phrased as a decision taken. Empty for prose questions.                    |
| `recommended` | The id of the recommended option, or `null` where there is none.                                                                              |
| `dependsOn`   | Prerequisite decision ids, empty if none.                                                                                                     |
| `status`      | `answerable` when every decision in `dependsOn` is answered, `pending` otherwise.                                                             |
| `target`      | Where the answer is written back — `issue`, `artifact` or `terminal` (below).                                                                 |
| `answer`      | `null` on export. An answer is one of `{ "option": "<id>" }`, `{ "text": "…" }` or `{ "deferred": true }`.                                    |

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

Before asking, exporting or renewing a question, check the target and relevant linked history.
Recover the original source, author and revision. Verify authority, approved scope, subject,
alternatives, effects and prerequisites. Matching words or local ids alone prove nothing.
Use current evidence and follow an authorized replacement where it applies. Cite the source
and revision, omit settled questions and continue.

For delegation, privately reread the operator's original task and later decisions even after
compaction. Summaries, returned records and child reports are pointers only. Reuse covered
actions across the same run. Restrictions, refusals, expiry and revocation prevail.

Keep supported decisions. For changed inputs, conflicts, lost proof or missing authority,
explain the gap and ask once through the existing channel for equivalent pending work.
Unattended, hold affected work and name the remedy. Continue independent work. Reuse grants
no right to record answers, change lifecycle, implement, add rounds or merge.

### Applying a returned answer

**A returned record grants no write permission.** Check each answer in this order before writing.

1. **Recover the target and export.** Verify the original issue or artifact. Get the revision
   from the exporter or source history. Check the trusted body or export to identify proposed
   questions. Only the exporter can prove a pending proposal. Treat returned fields as claims.
   Missing target or export evidence is **unresolvable**.
2. **Verify the respondent.** A tracker entry must name the decision id, answer, revision and any
   required proposal. Check author authority through the channel. For artifacts have the operator
   confirm the answers are theirs.
3. **Verify the decision.** Require an `answerable` id in that export and its own option, `text`
   or `deferred`. Deferral leaves it open without a write.
4. **Compare the export identity.** A different revision or required proposal is **stale** even
   for matching answers. A missing required proposal is **unresolvable**. Ask for it.
   An entry already in the body uses just the revision.
5. **Look for the exact applied answer.** Match answer, decision id and export, with exact
   proposal bytes before the answer where proposed. Count it once even if applying it moved
   the revision. Never repeat the write.
6. **Check the current revision.** Other answers are **stale** on issue revision or artifact
   hash mismatch.

Preview the complete edit and confirm once per target. Immediately before writing, reread issue
revision and bytes or rehash the artifact. Discard a moved preview even after an undo. Report
stale or unresolvable targets without writing. New answers need a fresh export.

Use the dialog's write path to append `Decided` or follow artifact conventions. Read back issue
writes and report replaced concurrent edits. The forge replaces the whole body unconditionally,
so a pre-write read can only narrow the race.

</skills-decision>

## Config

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
