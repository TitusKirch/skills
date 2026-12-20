# tituskirch-skills-setup — reference

Section-by-section setup detail, the profile rules, the reconcile sweeps and the feature offer. `SKILL.md` routes;
this is what each job actually does. The schema itself stays the single source of truth for keys,
types and defaults — nothing here restates it.

## Setup — config missing, or a section incomplete

Walk the sections; per section, propose from detection, ask only the **essentials**, and leave everything else an editable key. `false` for a whole section disables its skill outright.

**Forge & tracker selection is capability-gated** — always ask, never auto-select (not even when only one option works). Offer only forges/trackers whose tooling actually works here; show the rest with the reason they're out:

- **`github`** — viable only if the remote host is GitHub (`git remote get-url`) **and** `gh auth status` covers **that host**, GitHub Enterprise included. gh signed in to github.com while the remote is a different host → not viable.
- **`gitlab`** — viable only if the remote host is GitLab **and** `glab auth status` covers that host. **Self-hosted is the normal case**, so probe the host the remote names (`glab auth status --hostname <host>`), never `gitlab.com` by default; a `glab` signed in to gitlab.com while the remote is `gitlab.example.com` is **not** viable, and saying so is the whole point of the check.
- **`linear`** — viable only if a Linear MCP server answers (`get_workspace` / list teams). Several can — one per workspace — so name each server with the workspace it reports; the choice between them is the `linear.workspace` question below, not a second tracker.
- **`local`** — a **tracker** option only, never a forge. Always viable: the issues are committed files under `issue.local.dir` (default `.agents/issues`), so there is no tooling to probe and nothing to authenticate. Offer it where the repo cannot or will not publish its backlog — no working forge, an offline or air-gapped repo, a private scratch queue — and note that it leaves the **forge** axis untouched: a `local` tracker still opens its PRs on whatever the root `forge` says.
- **`none`** — always offered. Either omit the section (unconfigured — runs only when explicitly invoked) or write `false` to **disable** the skill outright (it refuses even when invoked). Prefer `false` when the repo has no working forge/tracker, so an accidental call stops cleanly.

A repo with no working forge/tracker just lands on `none` — no special-casing. The **forge** lives once at the repo root as `forge` (`github` or `gitlab`) and is shared by `pr` / `prune-branches` / `release` / `mergeDeps`; `release` implements GitHub only, so on a `gitlab` repo name that as a known gap rather than writing a section it cannot serve. When the remote is on neither forge, name that as the gap instead.

**`forgeHost` is proposed whenever the host is not the forge's public one**, and only then: a self-hosted GitLab or a GitHub Enterprise remote gets the key written outright, while a `github.com` / `gitlab.com` remote leaves it out, because deriving it from the remote is already correct there and a key set to its own default is the drift this skill exists to prevent. Never write a URL or a path into it — the schema takes a bare hostname with an optional port.

Preference keys at the root include `forge`, `forgeHost`, `language`, `verify`, `verifyRefs`, `verifyTiers`, `grillWith`, `attended`, `launcher`, `agents`, `preview`, `links`, `trustedBots`, `trust` and `defaultProfile`. Propose `verify` from the repository's check command and `verifyRefs` only for Git history it needs. Offer `verifyTiers`, `launcher`, `agents` and `preview` only on request.

- **root `language`** — existing config / repo language → ask → default `en`.
- **`commit`** — usually omit the whole block; `scopes` defaults to `auto`. Add `scopeVocab` / `instructions` only on an explicit preference.
- **`pr`** — `false`-or-omit; the forge comes from the root `forge` key (above). Propose `base` when the repo integrates onto a non-default branch (e.g. a `dev` branch exists). `title.convention` is `conventional` when commitlint or a Conventional-Commits history is present, else ask.
- **`issue`** — pick the tracker (above). For Linear, settle the workspace first: ask `get_workspace` of every reachable Linear server, and when more than one answers — or the user says the repo's issues live in another workspace than the one connected — have the user pick and write its URL key as `linear.workspace` (with a single server it stays optional; propose it anyway when the user works in several workspaces, since the next repo's setup is what adds the second server). Then list that server's teams and pick `linear.team` (the one required field); for `local` write nothing but the tracker unless the repo wants a directory other than `.agents/issues`. Set the languages, `title.convention` (`plain` default), and `labels.exclude` for catalog labels the agent must never auto-apply.
- **`release`** — `promote` is the one key worth asking about: it defaults to `false` (promotion is opt-in), so a repo that wants `pr.base` merged onto its release branch **must say so**. Propose `auto` when automation already opens the rollup PR (a workflow opening `base ← head` on push), `create` when nothing does, and leave it out when promotion isn't this skill's business. Branches and `timeout` default — omit them. `false` for the whole section when the repo has neither release tool set up: release-please, or release-me (`release-me.yaml`).
- **`mergeDeps`** — only when the repo wants its Dependabot (GitHub) or Renovate (GitLab) queue worked. On GitLab, ask for the bot account: `gitlab.bot`, its `id` and `login`, is required there and never guessed. `merge` is the key worth asking about: it defaults to `false` (report-only), so a repo that wants merges **must say so** (`patch` / `grouped` / `all`) — the same opt-in shape as `release.promote`. `verify` falls back to the root `verify`; `cap` defaults to 5 — omit both unless overriding.
- **`pruneBranches`** — only when the repo wants the built-in defaults changed. `age` defaults to 90 days and `protect` to empty, and the skill deletes nothing without a per-run confirmation, so there is no opt-in key to ask about — omit the section for most repos. Propose `protect` when the repo keeps long-lived branches the built-in set does not cover (a `release/*` it actually ships from, a `legacy-*` line); it **adds** to that set and can never shrink it.
- **`maintainRepo.schedule`** — offer `true` for default intervals or `false` to decline. Use `{ "<step>": { "days": <n> } }` for custom steps or intervals. Ordinary upkeep needs no schedule.
- **`links.chat`** — write the project's chat URL only where supplied. `sync-manifest-links` uses it for supported package metadata.
- **`docs`** — `preset` from project type (cli / package / app / service / infra), or `false` to opt out; language inherits root. `docs.instructions` for repo-wide docs wording, only on an explicit preference. **`render` is the one key here that must never be inferred** — it names the rendering theme the repo publishes its `docs/` through, and the tree that most needs it is often the one carrying no trace of it (a `docs/` pulled into someone else's multi-repo site has no dependency to find). So detect nothing: write it only when the user states the target, and leave it out otherwise, where absent correctly means the portable default.
- **`work`** — only when the repo runs the queue. Pick the tracker (above); it, `linear.team`, `linear.workspace` and `local.dir` fall back to `issue.*`. **On `local` the schema requires nothing alongside the tracker** — every key there has a default — so write the tracker and stop; the lifecycle `labels` are still read as **config keys** (they name the `state` field's values), while their strings go unused. Set `cap` (default 10), `branch` (`worktree` default), and the lifecycle `labels`. **On Linear set `linear.statuses` (startable states), `labels.repo` (the repo discriminator) and a team in either section — schema-enforced where `work.tracker` says so.** Also offer `linear.states` — the workflow-state map. It has no default (state names are per-team), and without it the worker moves the label but never the board, so propose it from the team's real states. **Two of its keys need care.** `accepted` is where AI review lands an issue and is deliberately **not** a terminal column — the work is still on `pr.base`, so propose a `Ready for release` / `Accepted` state and put it in `statuses` as well, because a human hands an accepted issue back by relabelling it without moving the state. `done` is terminal-shipped and **no work skill writes it**: propose it only where something will — Linear's own integration when `pr.base` **is** the default branch, or the `release` skill when the repo runs it — and otherwise leave it unmapped rather than mapping a `Done` nothing observes. **Say what the mapping is worth while proposing it:** every state in it is a **best-effort write**, because Linear's GitHub integration writes that same field on any pull-request event, label-blind, and nothing in the skills puts it back. So the team turns that integration's state automation off **and** keeps `statuses` wide enough to hold every state an eligible issue legitimately sits in — a human moving a card writes the same field, so that much stays required either way, and otherwise a state the repo never chose silently drops issues out of the queue. Widening it **further**, to cover what the integration writes, is a separate call and worth it only where `labels.approved` is a real label: under `labels.approved: false` there is no label gate left, `statuses` becomes the sole positive one, and widening hands the queue to the foreign writer instead. **What that repo does instead** is silence the automation, or restore a positive label gate — **not** leave `linear.states` unmapped: that settles what the board claims and nothing about the queue, because `statuses` is a separate key the schema requires and the selection query reads either way. **Four labels are on only where the tracker has them** — `needs triage`, `ai: refining`, `ai: awaiting approval`, `ai: reviewing`: name the missing ones, which the human creates, and set a key only for another spelling or `false`. On `local` each is on only where set; leave `reviewing` off there.

- **`trust`** — omit it for most repos: `trust.refine` and `trust.test` both default to `authority`, the author-authority rule as written. Propose `"manual"` for `refine` only when the user wants every issue, the maintainers' own included, to wait for an explicit adoption before refinement, and for `test` only when every pull request's head, the maintainers' own included, should wait for an approval naming its SHA before `review-external-pr` runs its checks. It can only tighten — there is no value that lets an author below the authority rule through — and it is never written into a profile, which the schema refuses.
- **`triageInbox`** — only when the repo wants new issues triaged. `comment` is the key worth asking about: it defaults to `false` (assess and report only), so a repo that wants the assessment posted on its issues **must say so** — the same opt-in shape as `mergeDeps.merge`. `cap` defaults to 10 — omit it unless overriding.
- **`superviseRepo`** — only when the repo wants something other than the defaults: `refine`, `implement`, `review` and `maintain` are all `true`, so write one only to switch that part off. `closeAccepted` is the key worth asking about: it defaults to `false` (accepted issues stay open), and `true` is the repo's standing approval for closing the issues a supervised run accepted.
- **`attended`** — never written to the base config. It defaults to `true`, and the base is what a local session reads, so `false` there would tell an attended human's skills that nobody is listening. It belongs in the profile an unattended runner selects — the next bullet — or in the repo-local file of a machine that only ever runs unattended ([Layers](#layers--committed-global-repo-local)).
- **`profiles`** — never propose one during setup. A profile answers "this context wants different values", which a fresh repo has no evidence for; write one only when the user names the context and what should differ in it. **The one exception is an offer, not a proposal:** the documented [`unattended` profile](#the-unattended-profile), offered when the repo runs a work loop (a `work` section other than `false`) or the user names an unattended runner, and no profile already sets `attended: false`. A declined offer writes nothing.

**Features close the setup.** After the sections, every applicable feature in the catalogue is offered with yes, no or not now ([Features](#features--offer-what-the-repo-has-not-decided)); the section bullets above say how to propose a feature's value where a yes needs one (`release.promote`, `mergeDeps.merge`, `maintainRepo.schedule`, the two labels).

**Fast-path** — most repos reduce to one real decision (commit auto-detects from commitlint, languages default to `en`, forges/trackers resolve to a single viable option or `none`). After detection, name only what is actually non-default and ask those — don't walk every section aloud when just `docs.preset` is open.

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

- **Write only the delta.** The overlay merges recursively, so a profile touching `work.branch` leaves every other `work` key intact. Repeating the base's values is the same no-op as writing a default, and it drifts the moment the base changes.
- **A fragment need not be valid alone, but the merged result must be.** The schema references section _shapes_ inside `profiles` — no required keys, no cross-key rules — precisely so `{"tracker": "linear"}` is writable. The constraints still apply to what the merge produces, so check the merged config, never the fragment.
- **Arrays and scalars replace; they do not merge.** A profile setting `commit.scopeVocab` replaces the whole list. Where the intent is "the base plus one more", the base is the wrong place for the shared part.
- **Profiles do not nest**, and a profile may not contain `profiles` or `$schema`.

**Selection is explicit.** `TITUSKIRCH_SKILLS_PROFILE` names the profile; failing that, `CI` holding a truthy value selects `ci`; failing both, the repo-local file's `defaultProfile`, then the global file's ([profiles in a private layer](#layers--committed-global-repo-local)). With none of the four, or a detected `ci` the config does not define, the resolver yields the base config unchanged; a private default naming no defined profile falls back to the base too, with a notice. An explicitly named profile that does not exist fails the resolver (exit `11`) — a typo or a renamed profile would otherwise drop its overlay silently, and an overlay that isolates work (worktrees, PRs) is exactly what must not vanish unnoticed. **Renaming a profile is therefore a breaking change for whatever launches it**: update every scheduler and launcher that sets the old name in the same change. When writing a profile, say which variable the context sets, because a profile nothing selects is dead config.

### The unattended profile

No profile is built in — profile names stay the repo's own, and the resolver treats `unattended` like any other name: selected by `TITUSKIRCH_SKILLS_PROFILE=unattended` (an exit `11` where no layer defines it), or by a private `defaultProfile` naming it when neither the variable nor CI detection selects a profile. What the docs publish is a profile to copy, and this skill offers to scaffold it:

```json
{
  "profiles": {
    "unattended": { "attended": false }
  }
}
```

`attended: false` is the whole delta. It turns every interview off whatever `grillWith` says, so the profile needs no `grillWith` of its own, and it grants no permission by itself — what an unattended run may still do outward comes from standing approvals the repo already has (the `approved` label, `mergeDeps.merge`), never from this profile. Name the selector in the plan: a launcher that neither sets `TITUSKIRCH_SKILLS_PROFILE=unattended` nor runs where a private default selects it runs attended, and its first question hangs. A private default selects it for every session in that clone — in every repo, for the global file — attended ones included. Where the repo already has a `ci` profile for the same runner, offer `"attended": false` inside that one instead of a second profile, since only one profile is selected per run.

**In reconcile & check**, treat profiles as first-class: a profile referencing a branch, label or template that no longer exists is the same drift as in the base, and an overlay whose every value now equals the base is worth reporting as removable. A repo that runs a work loop and defines no profile setting `attended: false` gets the [`unattended` profile](#the-unattended-profile) offered once in the plan's prompt group, never auto-fixed; a base config setting `attended: false` is reported, since every local session would read it too.

Write the file with a leading `$schema` key pointing at the canonical raw URL so editors validate it. Plan → confirm → write.

## Layers — committed, global, repo-local

Append `.json`, `.yaml` or `.yml` to each stem. Discover each layer independently. If multiple files match a layer, report all paths and stop.

| Layer      | Stem                                                                                       |
| :--------- | :----------------------------------------------------------------------------------------- |
| Global     | `$XDG_CONFIG_HOME/tituskirch-skills/config`, else `$HOME/.config/tituskirch-skills/config` |
| Repo       | `.tituskirch-skills` at the repository root                                                |
| Repo-local | `.tituskirch-skills.local` in the main worktree                                            |

Use the discovered file for setup, check, reconciliation and decision records. A new file uses JSON unless the user requests YAML. Edit only the intended entries, keeping the format, layer, unrelated settings and comments. For a YAML candidate, read it with `sh "$skill/templates/resolve-config.sh" --document --format yaml "$snapshot"`. Validate the JSON against the schema and layer rules, then compare the decoded keys and source diff. Recheck the revision and discovery after confirmation. Resolve the file again after writing.

Read layer permissions from the schema. Both private files accept `$schema` and `x-privateLayer` keys. Only the repo-local file also accepts `x-repoLocalLayer` keys, including `verifyRefs`. Profile fragments follow the same rules (exit `13` for refused paths). Each `agents` entry comes whole from its winning layer. `verify`, `verifyTiers`, `trustedBots`, `trust`, lifecycle labels and merge authority stay committed-only.

For `x-privateLayer` keys in the committed config, explain that all clones read them and offer a move with confirmation. Prefer repo-local for machine settings and global for `launcher` or `agents` that hold across repos. Include `defaultProfile`, which has effect only in private files. Keep any committed `verifyRefs` as the shared default and offer a repo-local override only where needed.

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
- **Not ignored** → offer the rule first as its own confirmed step. Use `gitignore-sync add tituskirch-skills` (or its skill) where it manages `.gitignore`, otherwise add the exact path to the committed `.gitignore`. If declined, stop the local config write.
- **Found an untracked, unignored local file** → check reports it. Reconcile offers the same separate confirmed rule even without a config write.

**Explain a surprising value from its layer.** `sh "$skill/templates/resolve-config.sh" --explain`, `$skill` being this skill's directory, prints per resolved leaf key the layer and profile that set it, never a value; `selectedBy` names what selected the profile: the environment, CI detection or the `local` or `global` default. In a check or reconcile report, name only the private layer a finding rests on — never print the private files whole.

The global file lives outside the repo: write it only where the user asks for a personal default, and say in the plan that it applies to every repo they work in.

## Reconcile & check — config exists

Desired-state, idempotent — a `--fix` linter for the config. **check** is the same job in report-only mode — it runs steps 1–2 and reports the drift, but never writes.

Check and reconcile report legacy entries and invalid or conflicting copies. Inspect both records, even with no base config. Exclude both legacy keys from preference proposals and automatic fixes. Give sync findings to the maintainer to resolve with `sync-template`. Setup owns only the offer history and can move it on separate attended confirmation.

1. Read the config and schema fresh (local `tituskirch-skills.schema.json`, else the canonical URL).
   On resolver exit 14, use `--document` with the affected file to inspect its base and profiles. Report each old key and its current name without exposing private values. Cover each permitted layer. If an old key and its replacement coexist, report the conflict for the owner to resolve.
2. Diff against the schema **and the repo**, then group the plan:
   - **Auto-fix (mechanical)** — unknown or removed keys (except a skill's old name, report only below), a value off the schema's enum with one unambiguous correction, a `commit.scopeVocab` missing a current skill / package scope, a missing `$schema` pointer, key ordering; and a **renamed lifecycle key** under `work.labels`, in the base or any profile — `ready` → `approved`, `working` → `implementing`, `reviewRequested` → `awaitingReview`, `needsHuman` → `escalated`, `done` → `accepted` — offered as a rename with its value kept. No release accepts both names, so the resolver exits `14` on such a config and `--document` reads the affected layer before resolution. A kept value that is an old default string (`ai: ready` …) is now a pin of the label the tracker still carries; say so in the plan, since renaming the tracker's labels is the operator's job and the pin can be dropped once they are renamed.
   - **Prompt (value-needing)** — every applicable feature the repo has **not decided** ([Features](#features--offer-what-the-repo-has-not-decided)), new ones first; a required value that is absent (`issue.tracker` `linear` with no `linear.team`, or `work.tracker` `linear` without `linear.statuses` / `labels.repo` — both schema-enforced), or a setting the repo can no longer satisfy (a `pr.base`, template, label, team, or `scopeVocab` folder that does not exist — or a `linear.workspace` no reachable Linear server reports).
   - **Report only** — a key written to its own default (suggest dropping it — resolution order makes it a no-op), never auto-removing one that documents deliberate intent, and **never a feature key set to `false`**, which is a recorded decline rather than a default; and a **label an issue template declares that the tracker doesn't have** (below); and a **skill-keyed entry under a renamed skill's old name** — under `agents` or `maintainRepo.schedule`, in the base or any profile — reported as an unknown skill with its new name in the message, never renamed or kept as an alias: `work-implement` → `implement-issue`, `work-implement-queue` → `implement-issue-queue`, `work-review` → `review-issue`, `work-review-queue` → `review-issue-queue`, `vhs-demo` → `record-demo`, `tituskirch-skills-config` and `configure-tituskirch-skills` → `tituskirch-skills-setup`. The `work` section keeps its name.
3. Show the **plan + diff**. Confirm preference edits and any feature-offer or migration writes as specified below. **check** only reports the findings, including new and pending features.

**Template labels are swept too.** An issue template's `labels:` is a claim about repo reality exactly like a `pr.base` or a lifecycle label, but nothing enforces it — and what an unknown name costs depends on **which path files the issue**. Through the **web chooser** an issue form applies the names that exist and drops the rest without a word ([syntax for issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms): _"If a label does not already exist in the repository, it will not be automatically added to the issue"_), so the template keeps looking correct while quietly doing less than it says. Through **`gh`** nothing is silent: every `--label` / `--add-label` is resolved to a label id _before_ the write, and the first miss aborts the **whole** call — `gh issue edit <n> --add-label zzz` answers `'zzz' not found` / `failed to update 1 issue` and changes nothing (verified against `gh` 2.92; `--label` on create goes through the same resolution). On that path a template naming a missing label does not file a lesser issue, it files **none**. So the drift is a quiet loss on one surface and a hard failure on the other — which makes this sweep more load-bearing, not less, and more so the more the templates are trusted: a template selected by reading it sends its declared labels straight into the create call.

**How the sweep runs.** Read every template under `.github/ISSUE_TEMPLATE/` — `*.yml` and `*.md` alike, never `config.yml`, which is the chooser's config and not a template — and collect the label names each declares. A legacy `.md` front matter may write them as a **comma-separated scalar** (`labels: bug, triage`) rather than a YAML sequence: split on commas and trim, or the sweep goes looking for one label named `bug, triage`. Check the collected names against the tracker's real labels — and against the **whole** catalog: `gh label list` fetches only the first 30 (`-L, --limit`, default 30), so use `gh label list --limit 1000 --json name` or `gh api repos/{owner}/{repo}/labels --paginate`. Truncation is harmless where it merely narrows a choice of labels, but here it **manufactures** findings — every existing label past the cutoff reads as missing, and the default sort is `created`, so which ones fall off is unrelated to which ones templates name. Compare **case-insensitively**: GitHub label names are unique case-insensitively and `gh` resolves them that way too, so a template declaring `Bug` against a repo's `bug` is not drift. On Linear check the configured team's labels instead — labels are team-scoped there — using the same catalog the `issue` skill caches. Report per finding **which template names which missing label**, plus the closest existing name where there is one (`enhancement` → `improvement`), so a human can tell a rename from an omission.

**Report only — never auto-fixed.** Creating the missing label and correcting the template are opposite repairs, and only the human knows which was meant. It is also outside what this skill writes: the finding names the drift, the fix stays with the user.

<skills-records>

## Repository records

`.tituskirch-skills.records.json` lives at the root of the current worktree. Commit it with the history it describes. Read it outside preference resolution, with legacy fallback from the unmerged base config only. The [records schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json) shares both legacy value shapes. A profile or private layer cannot supply a record.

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
    def version: type == "string" and test("^[0-9]+\\.[0-9]+\\.[0-9]+$");
    def tag: type == "string" and test("^v[0-9]+\\.[0-9]+\\.[0-9]+$");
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
| `work.*`                      | the repo runs the work loop                                                                                                                                |
| `work.refine.append`          | `refine-issue` can run — `work` is not `false` — and has a tracker to write to, `work.tracker` else `issue.tracker`; the work loop itself need not run     |
| `triageInbox.comment`         | `triage-inbox` has a tracker to post to — `work.tracker`, else `issue.tracker` — and `triageInbox` is not `false`                                          |
| `superviseRepo.closeAccepted` | A tracker that has a close (below), and neither `work`, `superviseRepo` nor `superviseRepo.review` is `false`                                              |

**`release`'s resolved chain** is `release.stages` when set, else `[head, base]` with `head` = `release.head`, else `pr.base`, else the default branch, and `base` = `release.base`, else the default branch. A repo with `pr.base: dev` and default branch `main` has an edge, no `stages` needed. **A tracker has a close** where `work.tracker`, else `issue.tracker`, is not `local`, and on Linear `work.linear.states.done` is mapped.

Resolve a rule the way the skill that reads the key resolves it, never by a shortcut of this skill's own — a stricter test here drops a setup that skill supports. An inapplicable feature is not offered and nothing is written for it.

**New against pending.** Read `featuresOffered` with [the records reader](#repository-records). An applicable undecided feature whose `since` exceeds that version is _new since the last offer_; the rest are _still undecided_. Without history, all are pending. With unreadable or conflicting history, report the cause and stop the feature offer and history write. Keep unrelated preference operations available.

**A confirmed attended offer records its catalogue version**, including offers whose only answers are explicit deferrals. Compare version components numerically and keep the higher version. Preview the actual answer edits and record diff together. After a confirmed legacy move, use a fresh offer plan. Under the shared lock, recheck both files, write and verify the preference answers, then write and verify the history. Check, unattended runs, empty offers and applying returned decision records leave history alone.

**When the offer runs.** At the end of every setup and reconcile, in every `features` run, and — the skill raising it by itself — whenever any run of this skill finds an applicable undecided feature the last offer did not show: one that is **new**, or any at all where `featuresOffered` is absent. That is what a skills update looks like from here, and a deferred feature alone never raises it again. `maintain-repo` reaches it through its reconcile step. **check** names the undecided features and asks nothing.

**Each feature gets its own answer**, shown with its sentence and its recommendation — the catalogue's, adjusted where the repo's signals say otherwise, with the signal named (a `dev` branch and a promotion workflow make `release.promote` a yes):

| Answer      | Writes                                                                    |
| :---------- | :------------------------------------------------------------------------ |
| **yes**     | the key's on-value (below)                                                |
| **no**      | `false`, on the feature key itself — `schedule: false`, never the section |
| **not now** | nothing — the feature stays unset and is offered again next run           |

**The on-value** is `true` for a boolean; for an enum, the value the section's setup bullet proposes, asked when more than one fits; for a label, the repo's own string.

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
