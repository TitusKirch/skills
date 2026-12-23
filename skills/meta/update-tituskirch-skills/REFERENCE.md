# update-tituskirch-skills — reference

## Installations

Offline evidence decides how each visible copy is updated. Never guess or switch its `installation.type`.

```sh
tool=$skill/templates/installation.py
set --; for entry in "$scope"/*/SKILL.md; do set -- "$@" --loaded "$entry"; done
python3 "$tool" freshness "$@"
```

- `skills-global` → `skills update <names> -g -y`.
- `skills-project` → `skills update <names> -p -y` from `scope` in that project's worktree, as its own commit.
- `managed` → fetch a release of the same source, plan `installation.py install`, repeat with `--apply`.
- `linked` → `git fetch` there, `python3 "$tool" forward --loaded <entry>`, then `pnpm skills:link`. If it leaves the checkout alone, report why and use it as is.
- `plugin` → the client's own updater, then a new session.
- `manual` → for a skill of this suite ask before replacing the folder. Neither origin nor local edits can be proven.

**Names** are the entries with `suite: true`. List and leave other sources, `mismatch` (edited locally) and new catalogue entries. An empty name list would update all sources. The version is what the recorded source and ref deliver now, usually the head of `main`. A pinned `ref` stays and is reported. Use the skills CLI already in use, else ask, and check its help for the scope flag. Verify each copy afterwards.

### Several repositories

Take the named repositories, or every Git repository directly in a named folder. Update shared installations once. Each repository gets its own worktree and commit. Show one combined diff and group equal questions. A failure stops only its repository. Carry over skill updates and config migrations, nothing else.

### Steps outside the config

- **Worker restrictions since T3 Code.** If `worker-guard.py status` lists one with a short model name such as `opus`, ask the operator to record it with provider and T3 Code model ID, then revoke the old one. Done when none is left.

## Private project store

Before preferences run `sh "$skill/templates/resolve-config.sh" --project`. Without a binding it prints `{"mode":"ordinary"}`. A refusal keeps ordinary behavior and returns its verified state path and ID. Use the trusted tool for any recorded choice. On error hold dependent actions, diagnose with `status` and report privately. Never fall back on missing context.

### Select storage

Drain before activation. Update or disable incompatible consumers, cores and standalone copies, since older ones miss bindings. Before downgrade drain and return or pause loops. External mode leaves source files, ignores, excludes, index, refs, stash and history untouched. Disclose Git metadata for locks and approved worktrees. Only the operator manages private Git.

The operator sets `TITUSKIRCH_PROJECT_TOOL` to the checked absolute [project store](templates/project-store.py) path in a verified matching installation. Never load code or tool paths from project data. Pass one JSON object on stdin from the coordinating clone. Keep requests, results and drafts private.

```sh
project_store() { python3 -I "$TITUSKIRCH_PROJECT_TOOL" "$1"; }
printf '%s\n' '{}' | project_store status
```

1. Start attended setup outside workflows with `TITUSKIRCH_PROJECT_STATE` and `TITUSKIRCH_PROJECT_BINDING` unset. Keep the original XDG state home (default `~/.local/state`) and both owner-only receipts. `.binding` ties the clone to its state directory. `.selected` pins the binding generation and finishes interrupted updates only from the exact prior or resulting state. Hold moved clones and stale or missing data. Losing all of it is undetectable. Before the first intent file, resume only the confirmed request with its token. Only `<canonical-main>.tkstack/` is an automatic candidate (`status` reports `unconfirmed`). Bare clones and `.skills/` need explicit paths.
2. Require owned real files and directories outside all source trees and Git data. Reject links and paths writable by others. Prefer modes 0700 and 0600. The operator prepares missing locations, e.g. `config.json` containing `{}` and empty `issues/`.
3. Use `preview` with e.g. `{"config":"/projects/app.tkstack/config.json","issues":"/projects/app.tkstack/issues"}`. Use null for an unused role, or for a competing committed alternative after showing both. Decline both with `{"refuse":true}` and reopen with a fresh selection. Show physical paths, issue inventory and config differences against main HEAD. Choose one config, never merge. Recheck after waits.
4. Ask once. Only on explicit attended confirmation repeat the request via `bind` adding `{"operator":true,"token":"<preview token>"}`. Check and unattended runs stop at preview. Binding authorizes storage only. Verify `status` and `resolve` with `{}`. After interruption finish only the exact confirmed intent via `recover-binding` with `{"operator":true}`. On `{"mode":"unconfirmed","reconfirm":true}`, or if only the first selection receipt exists, show the changes, preview the same locations again and get fresh confirmation.
5. Export the tool, `TITUSKIRCH_PROJECT_STATE` from `state` (canonical owner-only operational directory) and `TITUSKIRCH_PROJECT_BINDING` from `id` (32 lowercase hex digits) to every worker for a recorded choice, including refusal, across restarts and retries. Keep them out of project processes. Repeat installation checks and `resolve` before work and writes, with `{"worker":true}` for workers. Match mode, identity, `main`, `config`, `issues` and `records`. Hold changed, missing, copied or foreign state. Never replace an active tracker by rebinding.

Location never selects a tracker. Local intake and work share one directory. Hold conflicting `local.dir` values, unbound outside writes or external config selecting local without confirmed issues. Never create a checkout fallback. Check selected config, caller HEAD, main HEAD and pushed policy (`--committed-only --revision "$verified_pushed_sha"`) independently. Any refusal wins. Check `work` and `work.labels` opt-outs at both ends of a transition. A disabled `needsTriage` keeps that marker. Private settings may restrict, never grant.

### External setup and records

External mode skips checkout writers, migration apply, conversion, project installs and ignore edits. Preview preference edits only for a selected external config. The operator confirms and edits that file privately. Validate the result and repeat `preview` and confirmed `bind` at the new hashes with both roles, also after a change to the competing committed config. Then re-resolve and replan records.

Change [repository records](#repository-records) one at a time. `declinedProductSkills` is the full array of product IDs, `featuresOffered` the eligible offer version as a JSON string. Feature answers belong in config, including explicit false.

Run `read_record "$key"`, preview the change against its value and confirm it while attended. Repeat the read, compare the entire result and use its token in `write_private_record "$key" "$token" "$json_value"`. Verify by fresh read. Hold legacy conflicts. Never change committed records or another owner's key.

### Move or return one role

Only on explicit request. Keep all loops drained through readback, with every linked tree, claim, lock and lease checked. Reconcile or preserve drafts, pending work and private proposals under the old binding. Keep owner-only evidence outside the checkout. Gaps hold.

1. From the coordinating clone with the original state home and verified tool, unset worker state and binding. Pipe one JSON object to `project_store transfer-preview`. For example, `{"domain":"issues","action":"migrate","source":"/projects/app/.agents/issues","target":"/projects/app.tkstack/issues","evidence":"<private drain record>"}`. Supply actual evidence. Add `preserved` naming separate proof when needed. Use the exact committed main location or active outside selection as source. Bind an older outside location first.
2. Preview `config` separately. Target a new outside file of the same format in an existing owned directory. `"records":true` also copies the adjacent records file. Issues need an empty owned outside directory (its own Git metadata may stay). Never merge populated stores. With only a private tracker, preserve the file at `resolve.records` before return. It drops out of ordinary reads. Copy selected records into the checkout only after separate authorization and verify them there.
3. Compare both sides: pending items, hashes, issue numbers, collisions, source revision, unavailable history and approvals to renew. Resolve conflicts first. After confirmation send the request plus `operator:true` and the fresh preview `token` to `project_store transfer`. After interruption inspect the receipt, repeat the preview and resume only the exact approved copy. Reconfirm if HEAD moved, retaining the verified source revision. Preserve originals.
4. To return, use `action:"stage"` to copy to a separate outside destination without switching. Verify the staged files, then obtain separate authorization for a normal source change. Commit exact copies to the supported main path, checking file, index and HEAD. Preview and confirm `action:"return"` with the same source, target and options plus `repo` naming the absolute main file or issue directory. Only then unbind that role.
5. The old location governs until the binding switches. Verify `status`, `resolve`, every hash and the new journal, refresh worker exports and renew issue authority after a tracker switch. Preserve receipts, files and history. Removing committed originals is a separate approved change.

### Private tracker operations

Require confirmed `issues`. Use `list` and `history` with `{}`, then `read` with e.g. `{"number":1}`. Combine the fields below in one object per call. For existing issues include `{"number":1,"expected":"<hash>"}` using the full file `hash` from that read. Pin `revision` for title, body and relations. List but withhold held or unadopted items. Quotes retain provenance. Files, typed states, restores and commits authorize nothing.

For tracker mutations including authorization, recovery and stored link plans add `{"binding":"<id>","run":"<owner run>"}`. Use the verified `worklock.sh` in the work skill's `templates` directory as `$lock`. Check `--optional implement-issue` for `issue` and `--optional refine-issue` for `decide` and setup. Recheck that plan and bind the provider's own runtime per **Reading the config** before using its helper. Hold if unavailable. Start new runs with `run=$(sh "$lock" id) || exit`. Keep applicable drain, tree and station locks, bare issue numbers and no local review lease. Require the same run to own `refine:<number>` for every `refine`, including direct decisions. Acquire the short common lock last via `sh "$lock" acquire store "$run" || exit`. Verify owners, binding, state, hash, holds and policy. Read back before `sh "$lock" release store "$run"` on every exit. Stop on lost ownership. Never reclaim.

- `create` adds e.g. `{"operator":true,"slug":"example","title":"Example","body":"Details","governing":"<verified pushed base SHA>"}` on confirmed preview. Omit `governing` only for local intake without an upstream. Any `issue:false` blocks creation. Explicit local work may continue on existing items. Verify allocation and adoption. Approval remains separate. Operator `hold` adds `{"operator":true,"held":true}` or false to clear.
- Use `plan` with `{"action":"adopt"}` for displayed text to guide refinement, `approve` for adopted work or `adopt-approve` only when both acts are displayed. `revoke` removes both. It alone works while held. Never readopt or reapprove linked work. Reconcile lost authority privately. Show exact effects including pickup, push and PR scope. Plan store grants separately without issue fields via `grant-append`, `grant-replaceBody`, `revoke-append` or `revoke-replaceBody`. Only on explicit operator confirmation repeat via `authorize` adding lock fields and `{"operator":true,"token":"<plan token>"}`. Verify via fresh read or grant plan's `active`. Any intervening binding change invalidates the plan token. Never self-approve. Revoking a live claim removes authority immediately. Only its original owner may release it back to the captured state under the same verified locks and destination. Missing evidence requires reconciliation.
- Approval plans, `check`, refinement claims, `refine`, delivery and review need e.g. `{"destination":{"base":"dev","fetch":{"provider":"github","remote":"origin"},"push":{"provider":"github","remote":"origin"}}}`. For split SSH and API hosts add `target` (e.g. `code.example:8443/group/repo`) alongside `remote` per role. Reverify each role and pushed base independently. Pin approved `revision` from `check`. Repeat with current hash before work, publication and review. Hold any drift.
- Follow the station's local recipe. `transition` adds exact `from` and `to`, e.g. `{"from":null,"to":"refining"}`. Granted `refine` adds `{"mode":"append","body":"New text"}` or separately granted `replaceBody`. Verify adoption and `awaitingApproval`. Require fresh approval. Verified lifecycle, assignee, hold and review writes preserve existing approval.
- For delivery use **Publication proof** in `implement-issue`'s local recipe. `link-plan` checks branch, commit and request proposals. `link` records verified commits, rebase or publication. Read `linkage` and `reconcile` fresh evidence before handoff, review or cleanup. Use private linkage in place of source footers. Keep private details out of source and publications. Feedback stays private unless separately authorized.

For publication supply `{"push":{"source":{},"branch":"fix/example","head":"<full SHA>"}}` filling `source` with the exact `destination.push` object from verified `linkage`. For requests plan `prText` with `title` and `body`. Add `pr` to publication evidence containing the three push fields plus `target` (resolved `destination.fetch`), `number`, `base`, `title`, `body`, `state` (`open` or `merged`) and, on merge, `landed` SHA. Verify against authenticated readback. Include fresh evidence on transitions into and out of `awaitingReview`. Independent reviewers add positive `round` and `feedback`.

**Interruption.** Editors ignoring locks can race replacement. Preserve prior content, outside edits, temporary files, drafts and pending proposals. New files need exclusive rename support. For an interrupted issue write take the store lock and use `recover` with binding and run. The before hash means `not-applied`, the after hash completes the journal entry and checkpoint once. After config drift only reconcile the pinned intent, then confirm the changed config. Verify `history` and current files before any retry. Hold outside edits and readback mismatches. Missing or older journal evidence means unknown history. Never replay it.

## Setup — config missing, or a section incomplete

No file and `{}` give the same defaults, including English and worktrees. For German issues and PRs into `dev` use `{"issue":{"language":"de"},"pr":{"base":"dev"}}`. Offer one optional JSON or YAML file. Keep section opt-outs (`false`).

Run `sh "$skill/templates/resolve-config.sh" --detect`. Show evidence and gaps for toolchain, check command, docs URL, provider and integration branch. Ask only about material uncertainty. Detection permits neither checks nor publishing. In ordinary mode compare HEAD settings with the worktree via `--document --repo "$root"` before proposing edits.

Preference keys at the root include `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grilling`, `preview`, `links`, `taskAllowance`, `trustedBots` and `trust`.

- Preserve language, instructions, links, preview, scope and title exceptions. Propose only project decisions. Keep docs opt-outs and explicit URL pins.
- Offer reachable native trackers, Linear, local or none. Only ordinary local storage defaults to `.agents/issues`. Preserve template and label exclusions.
- Preserve release chains and timeouts. GitHub promotion needs an explicit choice of automated or skill-created rollup. Dependency merges default to report only. Confirm ceiling and GitLab bot ID and login. Preserve protected branches.
- Schedule only on opt-in: true for all applicable steps, or a map. Keep an existing selection.
- Keep manual trust, bot identity, review blockers, hints, mirror and supervisor decisions. Keep triage comments and supervised closure off without explicit approval. Use [features](#features--offer-what-the-repo-has-not-decided) for applicable offers.

### Tracker and feedback destinations

Show proposed effective values before confirmation and current values on check, including exceptions, disabled sections and gaps.

- **Code** — verify provider, host and full path independently with `--forge`. Native trackers must match that instance. Linear and local are independent.
- **Intake and queue** — ask once for `issue.tracker`. Enabled queues inherit it. Save `work.tracker` only for explicit differences or an enabled queue with absent or disabled `issue`. Never infer overrides. Identify saved overrides and confirm removal of redundant ones.
- **Lifecycle** — the queue tracker owns the issue and state. Use its approval rules. Ordinary local files retain verdict history. Resolve workspace, team and directory from `work` then `issue`. Show responding Linear workspaces and teams, pin ambiguous workspace and choose team. Check `work.linear.statuses` and `work.labels.repo` even for inherited Linear. Linear worktrees require GitHub regardless of feedback.
- **Feedback** — show explicit `work.feedback` or derive `pr` for `worktree`, `issue` for `branch:<name>`. Save only explicit differences. Private tracker feedback stays private. Otherwise name the queue thread or local file for `issue`, the bound PR/MR for `pr`. Show same-thread plain comment fallback for refused formal reviews and issue fallback for confirmed request absence or incompatible shared-branch `pr`.

Probe actual destinations read-only. Report unsupported combinations and access failures with reasons. Failed access cannot prove absence. Preserve config and hold affected writes until viable. Feedback changes apply prospectively.

Preserve Linear statuses, mappings and scope. Check automation against eligibility and approval gates. Accepted work may return from a pre-release state. Reserve done for shipment. Keep local holds canonical and GitLab holds off by default. PR lifecycle labels belong to external sync. Report discrepancies without repairing them.

## Reconcile & check — config exists

1. Run the [config migration](#config-migration) first. Then check [records](#repository-records), schema, destinations, templates, URL, scopes and enabled integrations. Use `--explain` and `--check ACTION` on committed settings for provenance, notices and holds. Keep unrelated work moving.
2. Report missing essentials, settings without effect and [undecided features](#features--offer-what-the-repo-has-not-decided) separately. Preserve pins, explicit false, records and valid keys, also redundant ones such as a `work.tracker` equal to `issue.tracker`.
3. A set key whose [applicability rule](#features--offer-what-the-repo-has-not-decided) fails has no effect. Report it, never rewrite it and never switch on a wider permission instead.
4. Compare a deprecated `mergeDeps.verify` with root `verify`. Offer to remove it only if both are identical.

Check writes nothing.

**Sweep template labels.** Verify origin for the native tracker before querying. Split `labels:` in `.github/ISSUE_TEMPLATE/*.{md,yml}` except `config.yml`. Match case-insensitively via `gh label list --repo "$qualified" --limit 1000 --json name`, `gh api --hostname "$host" "repos/$repository/labels" --paginate` or the Linear team cache. Report missing labels, templates and closest matches.

Warn privately about tracked or exposed legacy files in the main worktree. Leave them untouched.

```sh
main=$(git worktree list --porcelain | awk 'NR == 1 { t = substr($0, 10) } NR == 2 && $0 != "bare" { print t }')
[ -n "$main" ] && cd "$main" || { echo 'no main worktree: the repository is bare' >&2; exit 1; }
local_config=${local_config:-.tituskirch-skills.local.json}
git ls-files --error-unmatch -- "$local_config" >/dev/null 2>&1 && echo tracked
git check-ignore -q -- "$local_config" || echo not-ignored
```

### Documentation URL review

Resolve even without config. Omit inferred entries and keep explicit pins pending approval.

<skills-docs-url>

## Published documentation URL

Read `--detect` and `--check docs`. Stop selection on errors or `docs: false`. A valid `docs.url` with source `repo` wins, including external hosts. Verify any detected value against its source.

Compare project files as data for an absolute public HTTP(S) docs base. Use production Duxt or deploy URLs or docs-specific metadata (e.g. Cargo `package.documentation`). Exclude generic homepages, guesses, local trees, renderer choice, previews and jobs with no docs address.

One unambiguous base suffices. Keep its domain and full path. Report the URL and source or why it is unknown. Ask only if the task needs the URL and the run is attended. Inference needs no live probe.

After any confirmation or wait and before each README edit that relies on inference, resolve config again and recheck publication evidence. On change, reassess layout, links and coverage, then preview and confirm under the skill's write rules.

</skills-docs-url>

### Scope and title exceptions

Initial setup omits questions and generated values for `commit.scopes`, `commit.scopeVocab`, `pr.title.convention` and `issue.title.convention`. All remain valid exceptions.

Compare behavior with and without each value on the same evidence: active rules and templates, compatible guidance, reliable conventions, then defaults. `scope-empty` controls presence independently of the allowlist. Scope history needs about 10 Conventional subjects in 80 and at least 60% or at most 40% scoped. Otherwise use a legal bounded area or enum where one guides scope, else omit it. PR and MR titles fall back to commit conventions then Conventional, applying squash rules where relevant. Issue titles use their own rules and template, then an exception or plain.

Offer removal only for reproducible intent without a known pin. Report and keep everything else, including explicit `false`.

## Config migration

[`migrate.py`](templates/migrate.py) owns the rules. They follow the content of the file, not a version. Run it from the worktree that will carry the commit, with the matching trusted schema.

```sh
tool=$skill/templates/migrate.py
python3 "$tool" preview "$schema"
```

- `automatic` — the runtime ignores the key or the new spelling means the same. The update request covers it.
- `question` — a limit, refusal, permission, custom name or contradiction would be lost. Choices follow in brackets.
- `gap` — no rule and not in the schema. The run ends. Leave that config byte for byte unchanged, name the key and go on elsewhere.
- `kept` — valid, or a record its [owner](#repository-records) moves first.
- `inert` — in a personal file. Leave it private and untouched. Its limits and refusals stay questions until the operator removes them there.

**Worktree.** For an update, create one from the freshly fetched base: `pr.base`, then `dev`, then the default branch. Under `maintain-repo` use its tree and leave the commit to it. Never edit the user's checkout or push without a request. A [private config](#private-project-store) keeps its own preview and confirmation.

1. Write a private candidate in the same format with every `automatic` row applied. Keep questions, comments and annotations.
2. Show the complete diff, then ask all questions together with a recommendation each. Without questions go on directly. `take` applies the printed result, `off` sets the new key to `false`, `move` writes a profile value to the root. `keep`, also without an answer, leaves the key and the hold it causes. Name each lost limit. For a release route offer the matching `release.stages`.
3. Save answers as `{"<row>":"take"}` and update the candidate. Preview, confirm, replace the file in one step and read back. The tool never writes.

```sh
python3 "$tool" preview "$schema" "$candidate" [--answers "$answers"] [--observations "$facts"]
python3 "$tool" confirm "$schema" "$candidate" "$token" [same options]
python3 "$tool" read-back "$schema" "$candidate" "$receipt" [--observations "$facts"]
```

4. Run the repository's check and commit once. The resolver reads the committed file, so the old holds last until the commit reaches the branch being worked on. Say so.

**Locks.** Live work locks of the clone hold the write. Pass `--run <id>` for locks the calling run holds itself. Other clones are invisible, so ask that agents there finish first.

**Unattended** runs apply automatic rows, take no answers and list the questions.

**Labels.** Only taking a custom lifecycle label or another priority order needs the tracker. For **Tracker mapping preview** in `implement-issue` run `python3 -I "$tool" --mapping-revision "$old_sha"` as `current` and `--mapping-candidate "$absolute_candidate"` as `proposed`. After the commit use `--mapping-read-back "$new_sha"`. Relabel item by item on confirmation and read back. Then pass private observations: `scope`, `revision`, `complete: true`, `drained: true`, `leases: []` and `mappings` with each changed key and its observed value. Priorities are urgent, high, medium and low, bare or as `priority: high`, and native on Linear.

**Interrupted or drifted.** Compare the file with the original and the candidate. Preview again if it is still the original. On any other state keep both copies and reconcile. A second run finds nothing to do. To roll back, restore the previous commit and compatible skills together.

## Conversion

After migration use Python 3, jq and the matching schema with the [validator](templates/config-schema.jq). Convert the repository file only. Choose JSON, YAML or YML.

```sh
sh "$skill/templates/convert-config.sh" plan repo "$format" "$schema"
sh "$skill/templates/convert-config.sh" apply repo "$format" "$token" "$schema"
```

Show paths, mode, formatting changes and lost comment lines. Use the token only on explicit confirmation. Check and unattended runs stop at plan. Commit deletion and addition together and verify that revision.

After interruption run the script with `status repo`. Confirm again before `complete repo "$token" "$schema"` or `restore repo "$token" "$schema"`. Preserve intervening edits and follow its manual recovery on conflict. Report retained bytes and hash. To reverse a completed conversion publish the retained bytes without replacement before retiring the converted file, then verify exactly one active document. Only the operator removes backups.

<skills-records>

## Repository records

Commit [`.tituskirch-skills.records.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json) at the worktree root. External projects read main HEAD records as per-key defaults and write only beside external config or, for tracker alone, in private project state, never to a checkout or Git.

Set `resolver=$skill/templates/resolve-config.sh`. Run `read_record KEY [ordinary-snapshot-dir]` outside preference resolution. Only legacy keys fall back to the selected unmerged document. Recheck the installation and tool before use. Before each dependent action repeat the live read and compare it with the preview, including any private token. Stop on errors or drift.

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

**External only.** After separate attended confirmation use `write_private_record KEY TOKEN JSON_VALUE`. The tool checks, locks and verifies the write. Never remove source keys.

Change only the owner's entry. Check and unattended runs report legacy keys and owners. On interruption or collision preserve copies, report what landed and replan. For corrupt or unequal copies confirm the recovery source with the maintainer.

**Ordinary projects only from here.** Confirm both move diffs separately while attended. Read back the destination before removing the legacy key. For equal copies confirm only removal.

**Apply against the preview.** Hold this lock from fresh comparison through read-back. If busy, stop. After interruption inspect both files and verify the writer ended before clearing it.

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

Under the lock recheck revision, paths, modes, bytes and relevant preferences, and each live file again just before replacing it. On drift preserve the edit and reconfirm. Validate both candidates via schema or reader. Preserve everything else, including modes, format and comments. Stage beside destinations, rename and compare each read-back with its candidate. Reconcile failures before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff. Read back the base config before removing the record. Reverting the migration commit does the same at that revision.

</skills-records>

## Product skills

Use [roster signals](templates/product-skills.json) or explicit requests, never generic stacks, plain ignore files or incidental mentions. Report signal, source, tag, path, installed version, requirements and gaps. Bind to the official stable tag's commit. Offline, use verified local artifacts. Defer missing proof.

- Use `gitignore-sync info --json`. Skill v0.13.0 needs CLI ≥0.8.0 and stops on newer regions. Verify other tags and give recovery for a missing CLI. See the [installer guide](https://github.com/kirchDev/gitignore-sync/blob/v0.13.0/docs/3.manage/4.use-a-coding-agent.md).
- The public Duxt skill starts at `duxt@v0.27.0` ([release evidence](https://github.com/TitusKirch/skills/issues/663)). Verify every bundled reference and example against that installation's selected tag. Defer baseline-only, unpublished, incomplete or unverified artifacts. Check the target renderer separately before Duxt authoring.

Check reports matches. Unattended mode reports questions. In attended setup, reconcile or on request, ask yes, no or not now. [Read](#repository-records) `declinedProductSkills` first. Defer on errors and suppress refusals. Preview and confirm refusal or reopening. Use [private records](#external-setup-and-records) externally, the repo-wide records lock otherwise. Silence and deferral leave records alone.

Confirm the exact release, command, client, destination and effects separately. Use `skills add <verified-local-source> --skill <name> --agent <client> --project` for a supported project install. With pin support use the verified commit for remote sources. Use `--global` only for confirmed user scope. Upgrade on request with the same checks. Recheck everything before applying, reuse compatible installs and preserve other copies. Verify client discovery and report partial installs with their recovery.

### Ignore-rule hand-off

Delegate ignore edits to **Optional** `gitignore-sync` under its own protections. If unavailable, explain and offer separately confirmed recovery or installation. Leave legacy private files untouched.

## Features — offer what the repo has not decided

Offer only keys in the installed [feature catalogue](templates/features.json). Each entry has a stable `id`, answer path `key`, `summary`, default `recommend` and introduction release `since`. The newest `since` is the catalogue version.

A key set in the project document, including `false`, is decided and stays out of offers and drift reports. A disabled section makes its features inapplicable. Leave inapplicable keys unset:

- `release.promote` needs release-please, release-me or bumpthis and a promotion edge.
- `mergeDeps.merge` needs a bot opening requests. `mergeDeps.zeroMinorIsMajor` needs a `"grouped"` or `"all"` merge ceiling.
- `maintainRepo.schedule` needs an enabled `maintainRepo`.
- `verifyCi` needs GitHub worktree PRs, equivalent exact-head CI and declared tiers.
- `work.*` needs the work loop. `work.refine.append` needs enabled `work` and a Linear or local `work.tracker` or `issue.tracker`. GitHub and GitLab have no append, and `work.refine.replaceBody` is a separate, wider permission.
- `triageInbox.comment` needs an enabled inbox and a tracker to post to, `work.tracker` then `issue.tracker`.
- `superviseRepo.closeAccepted` needs a tracker that can close and enabled `work`, `superviseRepo` and `superviseRepo.review`.

**The release chain** is explicit `release.stages` or the current `[pr.base, default branch]`, reduced to `[default branch]` when the integration target is absent or equal. A single stage has no promotion edge. **A tracker has a close** where `work.tracker`, else `issue.tracker`, is not `local`, and on Linear `work.linear.states.done` is mapped.

Read `featuresOffered` via [repository records](#repository-records). List _new since the last offer_ (`since` above the record) before _still undecided_ (including deferrals). Without a record all are pending. On an unreadable or conflicting record report the cause and defer offers and history writes.

Offer after setup or reconcile, on `features` or on a new applicable feature, never for a deferral alone. Check reports only. Show each summary and recommendation, adjusting the latter with evidence.

- **Yes** writes the on-value: `true`, an enum (ask if several fit), or the repo's label. For `verifyCi`, confirm `{workflow, jobs}` using the active workflow filename and complete job names. Jobs must check out, assert and fully verify the exact head after readiness and updates. Omit an unproven offer. Name missing prerequisites without creating labels or workflows.
- **No** writes `false` on the key, never the entire section.
- **Not now** or silence leaves the key unset.

A confirmed attended offer records the greater catalogue version numerically, even for explicit deferral. Preview answers and history together. In external mode follow [its rules](#external-setup-and-records). Otherwise under the records lock write and verify answers, then history. Empty or displayed-only offers, check and returned answers leave history intact.

**Unattended runs write neither answers nor history.** They report both lists and return each feature as a [decision record](#decision-records) in one JSON array under a `Decision records` heading. `id` is the catalogue's. `question` asks whether to switch on the key, with its `summary`. `options` are `yes` (switch it on) and `no` (write `false`), `recommended` one of them, adjusted by the repo's signals. `dependsOn` is empty, `status` is `answerable`, `target` is `artifact` with the discovered `path` and hashed `revision`, and `answer` is `null`. _Not now_ is `{ "deferred": true }`. There is no inbox delivery.

Only an attended run applies a returned answer under [these rules](#applying-a-returned-answer), mapped as above.

**Other skills point once per run.** On first use of an applicable unset feature they print one line naming it and this skill, then use the default. A queue speaks for its workers.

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

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `update-tituskirch-skills`.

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

Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

Announce the plan before unattended work. Previews stop there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, history rewrites and all tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Verify outward grants per action, target and scope. Private preferences grant none. Separately enforce governing pushed policy, the sole source of standing grants. Recheck item approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs independent authority. Default-branch merges and releases require humans.

</skills-config>
