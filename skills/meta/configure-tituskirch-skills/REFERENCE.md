# configure-tituskirch-skills — reference

Section-by-section setup detail, the profile rules, the reconcile sweeps and the feature offer. `SKILL.md` routes;
this is what each job actually does. The schema itself stays the single source of truth for keys,
types and defaults — nothing here restates it.

## Setup — config missing, or a section incomplete

Walk the sections; per section, propose from detection, ask only the **essentials**, and leave everything else an editable key.

**Forge & tracker selection is capability-gated** — always ask, never auto-select (not even when only one option works). Offer only forges/trackers whose tooling actually works here; show the rest with the reason they're out:

- **`github`** — viable only if the remote host is GitHub (`git remote get-url`) **and** `gh auth status` covers **that host**, GitHub Enterprise included. gh signed in to github.com while the remote is a different host → not viable.
- **`gitlab`** — viable only if the remote host is GitLab **and** `glab auth status` covers that host. **Self-hosted is the normal case**, so probe the host the remote names (`glab auth status --hostname <host>`), never `gitlab.com` by default; a `glab` signed in to gitlab.com while the remote is `gitlab.example.com` is **not** viable, and saying so is the whole point of the check.
- **`linear`** — viable only if a Linear MCP server answers (`get_workspace` / list teams). Several can — one per workspace — so name each server with the workspace it reports; the choice between them is the `linear.workspace` question below, not a second tracker.
- **`local`** — a **tracker** option only, never a forge. Always viable: the issues are committed files under `issue.local.dir` (default `.agents/issues`), so there is no tooling to probe and nothing to authenticate. Offer it where the repo cannot or will not publish its backlog — no working forge, an offline or air-gapped repo, a private scratch queue — and note that it leaves the **forge** axis untouched: a `local` tracker still opens its PRs on whatever the root `forge` says.
- **`none`** — always offered. Either omit the section (unconfigured — runs only when explicitly invoked) or write `false` to **disable** the skill outright (it refuses even when invoked). Prefer `false` when the repo has no working forge/tracker, so an accidental call stops cleanly.

A repo with no working forge/tracker just lands on `none` — no special-casing. The **forge** lives once at the repo root as `forge` (`github` or `gitlab`) and is shared by `pr` / `prune-branches` / `release` / `mergeDeps`; `release` and `mergeDeps` implement GitHub only, so on a `gitlab` repo name that as a known gap rather than writing a section they cannot serve. When the remote is on neither forge, name that as the gap instead.

**`forgeHost` is proposed whenever the host is not the forge's public one**, and only then: a self-hosted GitLab or a GitHub Enterprise remote gets the key written outright, while a `github.com` / `gitlab.com` remote leaves it out, because deriving it from the remote is already correct there and a key set to its own default is the drift this skill exists to prevent. Never write a URL or a path into it — the schema takes a bare hostname with an optional port.

**Sixteen keys live at the root, not in a section** — `forge`, `forgeHost`, `language`, `verify`, `verifyRefs`, `verifyTiers`, `grillWith`, `attended`, `launcher`, `agents`, `preview`, `trustedBots`, `trust`, `featuresOffered`, `syncTemplate` and `defaultProfile` — because each is a fact about the **repo** or the **run** that several skills need: which forge and host, which language, which check command, which Git refs it reads and which narrower gates sit beside it, which interview engine, whether a human is at the terminal, how the work-loop queues, `refine-issue`'s consensus pair and `maintain-repo`'s steps start their workers and what each worker runs, where a client reaches the running app, which bots' words count as instruction, what an author may set in motion, and which feature catalogue the repo was last offered ([Features](#features--offer-what-the-repo-has-not-decided)), which only this skill writes, and which scaffold release the repo was last synced to, which only `sync-template` writes, and which profile a machine runs by default, which only a private layer sets ([Layers](#layers--committed-global-repo-local)). Put a shared fact in one skill's section and disabling that skill silently withdraws it from the others, so when a repo states its check command, write it as the root `verify`. `verifyRefs` is written only where that command reads Git history — the refs its tests resolve, such as `["origin/dev", "origin/main"]` — and otherwise left out, because every ref listed has to be fetched before a gate can run. `verifyTiers` is written only where the repo asks for narrower review gates — an ordered list of `{name, paths, verify}`, narrowest first — and never proposed from detection: the tiers are the repo's declaration, and the review infers none. `launcher` and `agents` are written only where the user names a launcher or a worker, never proposed: which client, model and effort a worker runs is the operator's budget, and an external launcher is usually switched on in a profile rather than in the base config. `preview` — the origin a client opens and its reachability, `local`, `private` or `public` — is written only where the user names a route, never proposed from detection, and usually one per profile, since a local session and a remote runner reach the app at different origins; provisioning that route is never this skill's write.

- **root `language`** — existing config / repo language → ask → default `en`.
- **`commit`** — usually omit the whole block; `scopes` defaults to `auto`. Add `scopeVocab` / `instructions` only on an explicit preference.
- **`pr`** — `false`-or-omit; the forge comes from the root `forge` key (above). Propose `base` when the repo integrates onto a non-default branch (e.g. a `dev` branch exists). `title.convention` is `conventional` when commitlint or a Conventional-Commits history is present, else ask.
- **`issue`** — pick the tracker (above). For Linear, settle the workspace first: ask `get_workspace` of every reachable Linear server, and when more than one answers — or the user says the repo's issues live in another workspace than the one connected — have the user pick and write its URL key as `linear.workspace` (with a single server it stays optional; propose it anyway when the user works in several workspaces, since the next repo's setup is what adds the second server). Then list that server's teams and pick `linear.team` (the one required field); for `local` write nothing but the tracker unless the repo wants a directory other than `.agents/issues`. Set the languages, `title.convention` (`plain` default), and `labels.exclude` for catalog labels the agent must never auto-apply.
- **`release`** — `promote` is the one key worth asking about: it defaults to `false` (promotion is opt-in), so a repo that wants `pr.base` merged onto its release branch **must say so**. Propose `auto` when automation already opens the rollup PR (a workflow opening `base ← head` on push), `create` when nothing does, and leave it out when promotion isn't this skill's business. Branches and `timeout` default — omit them. `false` for the whole section when the repo has no release-please setup.
- **`mergeDeps`** — only when the repo wants its Dependabot PR queue merged. `merge` is the key worth asking about: it defaults to `false` (report-only), so a repo that wants merges **must say so** (`patch` / `grouped` / `all`) — the same opt-in shape as `release.promote`. `verify` falls back to the root `verify`; `cap` defaults to 5 — omit both unless overriding. `false` for the whole section to disable the skill outright.
- **`pruneBranches`** — only when the repo wants the built-in defaults changed. `age` defaults to 90 days and `protect` to empty, and the skill deletes nothing without a per-run confirmation, so there is no opt-in key to ask about — omit the section for most repos. Propose `protect` when the repo keeps long-lived branches the built-in set does not cover (a `release/*` it actually ships from, a `legacy-*` line); it **adds** to that set and can never shrink it. `false` for the whole section to disable the skill outright.
- **`maintainRepo`** — only when the repo wants scheduled upkeep. `schedule` is opt-in per step — `{ "<step>": { "days": <n> } }`, keyed by the step's skill name — and only a step named there is ever due; there is no default interval to fall back on, so never propose one the user did not ask for. `schedule` is a feature: a no writes `schedule: false`, and a yes is followed by the question which steps and how many days each. The ordinary pass needs no config at all, so omit the section for most repos. `false` for the whole section to disable the skill outright.
- **`docs`** — `preset` from project type (cli / package / app / service / infra), or `false` to opt out; language inherits root. `docs.instructions` for repo-wide docs wording, only on an explicit preference. **`render` is the one key here that must never be inferred** — it names the rendering theme the repo publishes its `docs/` through, and the tree that most needs it is often the one carrying no trace of it (a `docs/` pulled into someone else's multi-repo site has no dependency to find). So detect nothing: write it only when the user states the target, and leave it out otherwise, where absent correctly means the portable default.
- **`work`** — only when the repo runs the queue. Pick the tracker (above); it, `linear.team`, `linear.workspace` and `local.dir` fall back to `issue.*`. **On `local` the schema requires nothing alongside the tracker** — every key there has a default — so write the tracker and stop; the lifecycle `labels` are still read as **config keys** (they name the `state` field's values), while their strings go unused. Set `cap` (default 10), `branch` (`worktree` default), and the lifecycle `labels`. **On Linear the schema requires `linear.team`, `linear.statuses` (startable states) and `labels.repo` (the repo discriminator) — set all three.** Also offer `linear.states` — the workflow-state map. It has no default (state names are per-team), and without it the worker moves the label but never the board, so propose it from the team's real states rather than leaving it out silently. **Two of its keys need care.** `accepted` is where AI review lands an issue and is deliberately **not** a terminal column — the work is still on `pr.base`, so propose a `Ready for release` / `Accepted` state and put it in `statuses` as well, because a human hands an accepted issue back by relabelling it without moving the state. `done` is terminal-shipped and **no work skill writes it**: propose it only where something will — Linear's own integration when `pr.base` **is** the default branch, or the `release` skill when the repo runs it — and otherwise leave it unmapped rather than mapping a `Done` nothing observes. **Say what the mapping is worth while proposing it:** every state in it is a **best-effort write**, because Linear's GitHub integration writes that same field on any pull-request event, label-blind, and nothing in the skills puts it back. So the team turns that integration's state automation off **and** keeps `statuses` wide enough to hold every state an eligible issue legitimately sits in — a human moving a card writes the same field, so that much stays required either way, and otherwise a state the repo never chose silently drops issues out of the queue. Widening it **further**, to cover what the integration writes, is a separate call and worth it only where `labels.approved` is a real label: under `labels.approved: false` there is no label gate left, `statuses` becomes the sole positive one, and widening hands the queue to the foreign writer instead. **What that repo does instead** is silence the automation, or restore a positive label gate — **not** leave `linear.states` unmapped: that settles what the board claims and nothing about the queue, because `statuses` is a separate key the schema requires and the selection query reads either way. **`labels.needsTriage` is the one label here the loops only read, never write, and it is off by default** — propose it, with the repo's exact spelling, whenever the repo's issue templates declare an untriaged marker (`needs triage`, `triage`, `status: needs-triage`); it is the repo's own label, so it can only ever be pinned, never defaulted, and left unset the skills stay blind to it.

- **`trust`** — omit it for most repos: `trust.refine` and `trust.test` both default to `authority`, the author-authority rule as written. Propose `"manual"` for `refine` only when the user wants every issue, the maintainers' own included, to wait for an explicit adoption before refinement, and for `test` only when every pull request's head, the maintainers' own included, should wait for an approval naming its SHA before `review-external-pr` runs its checks. It can only tighten — there is no value that lets an author below the authority rule through — and it is never written into a profile, which the schema refuses.
- **`triageInbox`** — only when the repo wants new issues triaged. `comment` is the key worth asking about: it defaults to `false` (assess and report only), so a repo that wants the assessment posted on its issues **must say so** — the same opt-in shape as `mergeDeps.merge`. `cap` defaults to 10 — omit it unless overriding. `false` for the whole section to disable the skill outright.
- **`superviseRepo`** — only when the repo wants something other than the defaults: `refine`, `implement`, `review` and `maintain` are all `true`, so write one only to switch that part off. `closeAccepted` is the key worth asking about: it defaults to `false` (accepted issues stay open), and `true` is the repo's standing approval for closing the issues a supervised run accepted. `false` for the whole section to disable the skill outright.
- **`syncTemplate`** — never proposed and never written here. It is `sync-template`'s record of the scaffold tag the repo was synced to and the deviations held against it, written by that skill alone after a confirmed sync; reconcile leaves it exactly as found, and **check** reports it only where it fails the schema.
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

The committed `.tituskirch-skills.json` holds what is true for everyone working on the repo. Two **private** files hold what is true for one person or one machine, and the resolver layers them around it — later wins, by the profile merge rule:

| Layer      | File                                                                                              | Holds                                 |
| :--------- | :------------------------------------------------------------------------------------------------ | :------------------------------------ |
| global     | `$XDG_CONFIG_HOME/tituskirch-skills/config.json`, else `~/.config/tituskirch-skills/config.json`  | one person's defaults for every repo  |
| repo       | `.tituskirch-skills.json` — committed                                                             | what is true for everyone on the repo |
| repo-local | `.tituskirch-skills.local.json` beside it, in the **main** worktree — never committed, clone-wide | one machine's overrides of this repo  |

**Which keys belong where is the schema's mark, never a judgement made here.** A private layer may set only keys marked `x-privateLayer` — the personal and machine settings — plus `$schema`; the resolver refuses any other with its path and layer (exit `13`), and a profile fragment in a private layer is held to the same mark. Read the marks from the schema like every other fact about a key. Trust identities, the verification command, lifecycle labels and merge authority are never marked: they stay governed by the committed file, and no private file reaches them, directly or through a profile.

**A marked key stays legal in the committed file.** Nothing is refused there. Where setup, reconcile or check finds one in the committed config — `work.concurrency` sized for one machine, `attended: false` in the base — **explain** that it is a machine setting every clone reads, and **offer** to move it to the repo-local file; move it only after confirmation, and never as an auto-fix. Where the user states a value that is plainly one machine's, propose the repo-local file for it in the first place. A `defaultProfile` in the committed file selects nothing — only the private files set a default — so report it with the same offer.

**Profiles in a private layer.** A private file may define profiles and select one with `defaultProfile`; definitions merge by name across the layers and the selected profile is applied once, last. Selection runs `TITUSKIRCH_SKILLS_PROFILE`, then CI detection, then the repo-local `defaultProfile`, then the global one. A private default naming a profile no layer defines falls back to the base config with a notice; an undefined name in the environment variable stays an error. Write a private profile only where the user names it, exactly as for a committed one.

**A repo-local file is written only where it is ignored and untracked.** Check both at the main worktree's root before the plan offers the write — a linked worktree shares its clone's file, so that root is where it lives:

```sh
cd "$(git worktree list --porcelain | sed -n '1s/^worktree //p')"
git ls-files --error-unmatch -- .tituskirch-skills.local.json >/dev/null 2>&1 && echo tracked
git check-ignore -q -- .tituskirch-skills.local.json || echo not-ignored
```

- **Tracked** → never write it. The resolver refuses a tracked local file, so say so and offer `git rm --cached` plus the ignore rule, both after confirmation.
- **Not ignored** → offer the ignore rule first, as its own confirmed step: through `write-gitignore` where gitignore-sync manages the `.gitignore` (the rule goes in the free zone, never the managed region), else as one line in the committed `.gitignore`, so every clone gets it — never `.git/info/exclude`, which covers one clone only. The rule belongs in gitignore-sync's `agents` stack in the end; until that stack carries it, the repo holds it itself. Declined → write nothing to the local file.

**Explain a surprising value from its layer.** `sh templates/resolve-config.sh --explain` prints, per leaf key of the resolved config, the layer and profile that set it, never a value, and `selectedBy` names whether the environment, CI detection or the `local` or `global` default selected the profile. In a check or reconcile report, name the private layer a finding rests on, and only that — never print the private files whole.

The global file lives outside the repo: write it only where the user asks for a personal default, and say in the plan that it applies to every repo they work in.

## Reconcile & check — config exists

Desired-state, idempotent — a `--fix` linter for the config. **check** is the same job in report-only mode — it runs steps 1–2 and reports the drift, but never writes.

1. Read the config fresh **and** the schema (local `tituskirch-skills.schema.json`, else fetch the canonical URL).
2. Diff against the schema **and the repo**, then group the plan:
   - **Auto-fix (mechanical)** — unknown or removed keys (except a skill's old name, report only below), a value off the schema's enum with one unambiguous correction, a `commit.scopeVocab` missing a current skill / package scope, a missing `$schema` pointer, key ordering; and a **renamed lifecycle key** under `work.labels`, in the base or any profile — `ready` → `approved`, `working` → `implementing`, `reviewRequested` → `awaitingReview`, `needsHuman` → `escalated`, `done` → `accepted` — offered as a rename with its value kept. No release accepts both names, so the resolver exits `14` on such a config and this step reads the file itself. A kept value that is an old default string (`ai: ready` …) is now a pin of the label the tracker still carries; say so in the plan, since renaming the tracker's labels is the operator's job and the pin can be dropped once they are renamed.
   - **Prompt (value-needing)** — every applicable feature the repo has **not decided** ([Features](#features--offer-what-the-repo-has-not-decided)), new ones first; a required value that is absent (`issue.tracker` `linear` with no `linear.team`, or `work.tracker` `linear` without `linear.statuses` / `labels.repo` — both now schema-enforced by if/then), or a setting the repo can no longer satisfy (a `pr.base`, template, label, team, or `scopeVocab` folder that does not exist — or a `linear.workspace` no reachable Linear server reports).
   - **Report only** — a key written to its own default (suggest dropping it — resolution order makes it a no-op), never auto-removing one that documents deliberate intent, and **never a feature key set to `false`**, which is a recorded decline rather than a default; and a **label an issue template declares that the tracker doesn't have** (below); and a **skill-keyed entry under a renamed skill's old name** — under `agents` or `maintainRepo.schedule`, in the base or any profile — reported as an unknown skill with its new name in the message, never renamed or kept as an alias: `work-implement` → `implement-issue`, `work-implement-queue` → `implement-issue-queue`, `work-review` → `review-issue`, `work-review-queue` → `review-issue-queue`, `vhs-demo` → `record-demo`, `tituskirch-skills-config` → `configure-tituskirch-skills`. The `work` section keeps its name: it names the loop, not a skill.
3. Show the **plan + diff**; on confirm, write **only** config keys. **check** stops here — it never writes; its report lists the undecided features, new and pending apart, and asks nothing.

**Template labels are swept too.** An issue template's `labels:` is a claim about repo reality exactly like a `pr.base` or a lifecycle label, but nothing enforces it — and what an unknown name costs depends on **which path files the issue**. Through the **web chooser** an issue form applies the names that exist and drops the rest without a word ([syntax for issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms): _"If a label does not already exist in the repository, it will not be automatically added to the issue"_), so the template keeps looking correct while quietly doing less than it says. Through **`gh`** nothing is silent: every `--label` / `--add-label` is resolved to a label id _before_ the write, and the first miss aborts the **whole** call — `gh issue edit <n> --add-label zzz` answers `'zzz' not found` / `failed to update 1 issue` and changes nothing (verified against `gh` 2.92; `--label` on create goes through the same resolution). On that path a template naming a missing label does not file a lesser issue, it files **none**. So the drift is a quiet loss on one surface and a hard failure on the other — which makes this sweep more load-bearing, not less, and more so the more the templates are trusted: a template selected by reading it sends its declared labels straight into the create call.

**How the sweep runs.** Read every template under `.github/ISSUE_TEMPLATE/` — `*.yml` and `*.md` alike, never `config.yml`, which is the chooser's config and not a template — and collect the label names each declares. A legacy `.md` front matter may write them as a **comma-separated scalar** (`labels: bug, triage`) rather than a YAML sequence: split on commas and trim, or the sweep goes looking for one label named `bug, triage`. Check the collected names against the tracker's real labels — and against the **whole** catalog: `gh label list` fetches only the first 30 (`-L, --limit`, default 30), so use `gh label list --limit 1000 --json name` or `gh api repos/{owner}/{repo}/labels --paginate`. Truncation is harmless where it merely narrows a choice of labels, but here it **manufactures** findings — every existing label past the cutoff reads as missing, and the default sort is `created`, so which ones fall off is unrelated to which ones templates name. Compare **case-insensitively**: GitHub label names are unique case-insensitively and `gh` resolves them that way too, so a template declaring `Bug` against a repo's `bug` is not drift. On Linear check the configured team's labels instead — labels are team-scoped there — using the same catalog the `issue` skill caches. Report per finding **which template names which missing label**, plus the closest existing name where there is one (`enhancement` → `improvement`), so a human can tell a rename from an omission.

**Report only — never auto-fixed.** Creating the missing label and correcting the template are opposite repairs, and only the human knows which was meant. It is also outside what this skill writes: the finding names the drift, the fix stays with the user.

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

| Feature                        | Applicable only where                                                                                                                                                                                                                                                                                                                                                               |
| :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release.promote`              | `release` detects a release tool it drives (release-please or release-me) and **its own resolved chain has an edge** — `release.stages` when set, else `[head, base]` with `head` = `release.head`, else `pr.base`, else the default branch, and `base` = `release.base`, else the default branch. A repo with `pr.base: dev` and default branch `main` has one, no `stages` needed |
| `mergeDeps.merge`              | a dependency bot opens requests                                                                                                                                                                                                                                                                                                                                                     |
| `mergeDeps.zeroMinorIsMajor`   | `mergeDeps.merge` is `"grouped"` or `"all"` — the only ceilings that let a minor through, so the only ones where tiering it as a major changes what merges                                                                                                                                                                                                                          |
| `maintainRepo.schedule`        | `maintainRepo` is not `false`                                                                                                                                                                                                                                                                                                                                                       |
| `work.*`                       | the repo runs the work loop                                                                                                                                                                                                                                                                                                                                                         |
| `work.queueBranch`             | `work.branch: worktree`                                                                                                                                                                                                                                                                                                                                                             |
| `work.labels.needsTriage`      | the repo has a triage label                                                                                                                                                                                                                                                                                                                                                         |
| `work.labels.refining`         | `refine-issue` can run — `work` is not `false` — and has a tracker to write to, `work.tracker` else `issue.tracker`; the work loop itself need not run                                                                                                                                                                                                                              |
| `work.labels.awaitingApproval` | `refine-issue` can run — `work` is not `false` — and has a tracker to write to, `work.tracker` else `issue.tracker`; the work loop itself need not run                                                                                                                                                                                                                              |
| `work.refine.append`           | `refine-issue` can run — `work` is not `false` — and has a tracker to write to, `work.tracker` else `issue.tracker`; the work loop itself need not run                                                                                                                                                                                                                              |
| `triageInbox.comment`          | `triage-inbox` has a tracker to post to — `work.tracker`, else `issue.tracker` — and `triageInbox` is not `false`                                                                                                                                                                                                                                                                   |
| `superviseRepo.closeAccepted`  | A tracker that has a close — `work.tracker`, else `issue.tracker`, is not `local`, and on Linear `work.linear.states.done` is mapped — and neither `work`, `superviseRepo` nor `superviseRepo.review` is `false`                                                                                                                                                                    |

Resolve a rule the way the skill that reads the key resolves it, never by a shortcut of this skill's own — a stricter test here drops a setup that skill supports. An inapplicable feature is not offered and nothing is written for it.

**New against pending — measured against the last offer, not against the answers.** The baseline is the root key `featuresOffered`: the catalogue `version` the last attended offer showed. An undecided feature whose `since` is newer is **new** — an update introduced it after that offer; one at or below it is **pending** — offered before and not yet answered, a deferred one included. Without the key no offer is recorded, and every undecided feature is pending. Name the new ones first: _"new since the last offer"_, then _"still undecided"_.

The answers cannot serve as the baseline: a repo that answered a `0.11.0` feature and deferred a `0.15.0` one has decided nothing newer than `0.11.0`, so the deferred feature would be announced as new again on every run. Only a record of what was **shown** tells a deferral from an update.

**`featuresOffered` is written with the answers, in the same confirmed write**: set to the catalogue's `version` whenever an attended offer was answered — every answer _not now_ included, since the features were shown all the same. It is never lowered, never written by **check** or by an unattended run, never written when nothing was offered, and never placed in a profile. It records no answer: a deferred feature stays unset.

Two consecutive runs on one installed version, as the rule has to read them:

| Run                         | Config before                                          | Offered                                                          | Written                                                                |
| :-------------------------- | :----------------------------------------------------- | :--------------------------------------------------------------- | :--------------------------------------------------------------------- |
| 1, catalogue `0.17.0`       | `featuresOffered: "0.11.0"`, `release.promote` decided | new: `reviewing`, `needsTriage`; pending: `parallel`             | `needsTriage` (yes), `featuresOffered: "0.17.0"`; `reviewing` deferred |
| 2, same catalogue           | as written by run 1                                    | pending: `reviewing`, `parallel` — **nothing new**               | the answers only; `featuresOffered` already `0.17.0`                   |
| 3, after an update `0.31.0` | as written by run 2                                    | new: the features with `since` above `0.17.0`; pending: the rest | the answers, and `featuresOffered: "0.31.0"`                           |

**When the offer runs.** At the end of every setup and reconcile, in every `features` run, and — the skill raising it by itself — whenever any run of this skill finds an applicable undecided feature the last offer did not show: one that is **new**, or any at all where `featuresOffered` is absent. That is what a skills update looks like from here, and a deferred feature alone never raises it again. `maintain-repo` reaches it through its reconcile step. **check** names the undecided features and asks nothing.

**Each feature gets its own answer**, shown with its sentence and its recommendation — the catalogue's, adjusted where the repo's signals say otherwise, with the signal named (a `dev` branch and a promotion workflow make `release.promote` a yes):

| Answer      | Writes                                                                                                                                                                                                                                                                                                                 |
| :---------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **yes**     | the key's on-value: `true` for a boolean; for an enum, the value the section's setup bullet proposes, asked when more than one fits; for a label, the repo's own string; for a map (`maintainRepo.schedule`), the entries asked for **after** the yes — a yes with no entries given writes nothing and stays _not now_ |
| **no**      | `false`, on the feature key itself — `schedule: false`, never the section                                                                                                                                                                                                                                              |
| **not now** | nothing — the feature stays unset and is offered again next run                                                                                                                                                                                                                                                        |

Setup and reconcile may present the features as one list, but **a list shown records nothing**: a feature the human did not answer is _not now_. A yes never creates the label or workflow the feature relies on — it names what is missing, and creating it stays the human's.

**Unattended (`attended: false`), nothing is recorded.** The run asks nothing and writes no feature key and no `featuresOffered`. Its report names each applicable undecided feature under _"new since the last offer"_ or _"still undecided"_, and then carries every one of them as a **decision record** ([Decision records](#decision-records)) — returned directly, one JSON array under a `Decision records` heading, the way a terminal export is. One feature is one record:

| Field         | For a feature                                                                                                                                                     |
| :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | the catalogue's `id` — stable across exports and across a key's rename                                                                                            |
| `question`    | whether to switch on the key, with the catalogue's `summary`                                                                                                      |
| `options`     | `yes` and `no`, each stated as the decision taken — switch the key on, write `false` to it. _Not now_ is the record's own `{ "deferred": true }`, never an option |
| `recommended` | `yes` or `no` — the recommendation the offer would show, the catalogue's adjusted by the repo's signals                                                           |
| `dependsOn`   | empty — an applicable feature never waits on another's answer                                                                                                     |
| `status`      | `answerable`                                                                                                                                                      |
| `target`      | `artifact`, `path` `.tituskirch-skills.json`, `revision` the file's blob hash as read (`git hash-object .tituskirch-skills.json`)                                 |
| `answer`      | `null`                                                                                                                                                            |

```json
{
  "version": 1,
  "id": "review-lease",
  "question": "Switch on work.labels.reviewing? The review loop claims an issue with its own label before reviewing it, …",
  "options": [
    { "id": "yes", "text": "Switch on work.labels.reviewing." },
    { "id": "no", "text": "Decline it: write work.labels.reviewing: false." }
  ],
  "recommended": "yes",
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

The config file is untouched by the export. **A returned answer is applied by an attended run of this skill**, under the rules for applying one below, and written exactly as the same answer given in the offer: yes the key's on-value, no `false`, deferred nothing. Applying records writes no `featuresOffered` — the human answered records, not an offer of the catalogue. Delivery to an inbox waits until an inbox consumer exists; there is none today.

**Other skills point, they do not ask.** A skill that reads a feature key and finds it unset prints **one line** on its first use in a run, naming the feature and `configure-tituskirch-skills`, and goes on with the default. It writes nothing, asks nothing, and a decided feature — `false` included — keeps it quiet, as does one this skill would not offer here because it is inapplicable. **Once per run, whoever reads the key:** a queue's line covers the keys its workers read, so a worker a queue started prints none of its own, and a worker run directly prints its own.

| Key                            | Pointed at by                                                                    |
| :----------------------------- | :------------------------------------------------------------------------------- |
| `release.promote`              | `release`                                                                        |
| `mergeDeps.merge`              | `merge-deps`                                                                     |
| `mergeDeps.zeroMinorIsMajor`   | `merge-deps`                                                                     |
| `maintainRepo.schedule`        | `maintain-repo`                                                                  |
| `work.parallel`                | `implement-issue-queue`, `review-issue-queue`, `refine-issue-queue`              |
| `work.queueBranch`             | `implement-issue-queue`, `implement-issue`                                       |
| `work.labels.reviewing`        | `review-issue-queue`, `review-issue`                                             |
| `work.labels.needsTriage`      | `implement-issue-queue`, `implement-issue`, `refine-issue`, `refine-issue-queue` |
| `work.labels.refining`         | `refine-issue`, `refine-issue-queue`                                             |
| `work.labels.awaitingApproval` | `refine-issue`, `refine-issue-queue`                                             |
| `work.refine.append`           | `refine-issue`, in its autonomous mode, and `refine-issue-queue`                 |
| `triageInbox.comment`          | `triage-inbox`                                                                   |
| `superviseRepo.closeAccepted`  | `supervise-repo`                                                                 |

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
| `artifact` | `path` — the file, relative to the repo root; `revision` — the git blob hash of the file's contents as read (`git hash-object <path>`), committed or not                                                                                                      |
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
compared byte for byte with that text; for an artifact, its contents hashed again. **Either one
moved → the preview is discarded, nothing is written, and the target is reported stale**: the
confirmation covered an edit to a text that no longer stands, and writing it would replace
whatever moved it. Equal bytes do not save a moved revision — an edit that was made and then
undone during the confirmation leaves the body as it was and the revision newer, and the answer
still names the old one. A retry whose exact answer is already recorded is still done at step 5,
without a write.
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

The config is `.tituskirch-skills.json` at the **consuming repo's** root — committed, optional, and shared by every TitusKirch skill. Absent means detection and built-in defaults, never an error. Its keys, types and defaults are defined by [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).

**Two private layers sit around it**, both optional and never committed: the user's **global** file, `$XDG_CONFIG_HOME/tituskirch-skills/config.json` (else `~/.config/tituskirch-skills/config.json`), for personal defaults in every repo, and the clone's **repo-local** `.tituskirch-skills.local.json` beside the committed file, for one machine's overrides of this repo. Later layers win — global, then committed, then repo-local — by the merge rule below. A private layer may set **only** the keys the schema marks `x-privateLayer`, the personal and machine settings, and nothing beneath one; any other key is refused with its path and layer, and a private value never replaces a non-object the committed config holds above it, so a committed `"work": false` stays off. Trust, the verification command, lifecycle labels and merge authority stay governed by the committed file. The repo-local file is **clone-wide**: a linked worktree reads the main worktree's local file and its own committed config, and a tracked local file is refused.

**Resolve it before reading it.** A repo may define `profiles` — named overlays for an execution context, so a remote runner can open pull requests where a local session commits directly. [`templates/resolve-config.sh`](templates/resolve-config.sh) prints the resolved config, and every skill ships the same copy, so they all see the same values:

```sh
# Fill in this skill's own directory — the path this file was loaded from, not the
# repo being worked on. It is a blank to fill, not a variable that is already set.
skill=/absolute/path/to/this/skill

resolved=$(sh "$skill/templates/resolve-config.sh"); status=$?
case $status in
0)  [ -n "$resolved" ] || resolved='{}' ;;   # ran fine; empty means the repo has no config
10) resolved= ;;                           # no jq — read the file yourself, see below
*)  echo "resolve-config failed ($status)" >&2; exit 1 ;;   # 11: unknown profile named · 12: not one JSON object · 13: private layer refused · 14: renamed key
esac
```

**A failure here is never silent.** Any exit other than `0` or `10` means the resolver could not be found, could not run, was told to select a profile the config does not define, found a config file that is not exactly one JSON object — an empty file, two documents and an array all exit `12`, because a file that is there and unreadable is a broken config and never "no config" — refused a private layer with exit `13`, naming the file and each key it may not set, or found a renamed `work.labels` key — `ready`, `working`, `reviewRequested`, `needsHuman` or `done`, in the base or in any profile — and exits `14`, naming the key it is now (`approved`, `implementing`, `awaitingReview`, `escalated`, `accepted`). The same exit `14` stops a skill keyed under its old name — an entry under `agents` or `maintainRepo.schedule` keyed `work-implement`, `work-implement-queue`, `work-review`, `work-review-queue`, `vhs-demo` or `tituskirch-skills-config`, in the base or in any profile — reported as an unknown skill and naming the skill's new name, never read as the new one. The only wrong response is to carry on with `{}` — that reports the repo's defaults as if they were its settings. Stop and say what failed.

The profile comes from `TITUSKIRCH_SKILLS_PROFILE`, falling back to `ci` when `CI` holds a truthy value, then to the repo-local file's `defaultProfile`, then to the global file's, and to no profile otherwise. An unset name, or a detected `ci` the config does not define, yields the base config unchanged; so does a private `defaultProfile` naming no defined profile, with a notice. A `TITUSKIRCH_SKILLS_PROFILE` naming no defined profile exits `11` — a renamed profile stops the run rather than silently dropping its overlay. Any layer may define profiles: definitions merge by name in layer order, a private layer's fragment may set only what the layer itself may, and the selected profile is applied once, last.

**The merge is a rule, not just a command.** Objects merge recursively at any depth, arrays and scalars are replaced rather than concatenated, an explicit `null` sets null rather than deleting a key, and `profiles` is dropped from the result, as is `defaultProfile`. Any path that resolves the config by other means owes the same semantics.

**Name the private layers a plan relies on.** Where a value the plan acts on came from the global or repo-local file, the plan says which — `sh "$skill/templates/resolve-config.sh" --explain` prints, per leaf key, the layer and profile that set it, never a value, and `selectedBy` names what selected the profile — `env`, `ci`, or the `local` or `global` file's default. A profile a private default selected is a private layer the plan relies on, even where every value it sets is committed. Name only what the plan relies on; never dump the private files.

**A committed revision read from a copy keeps the clone.** Where a recipe resolves a committed file written to a temporary path, it passes `--repo <checkout>` before the path, so the clone's private layers, and the profile they select, apply to the copy as they do to the working tree.

**`jq` may not be installed.** It ships preinstalled on none of Windows, macOS or Linux, and `gh`'s built-in `--jq` is no substitute — that filters API responses, it cannot read a local file. `resolve-config.sh` exits `10` in that case. Do **not** fall through to defaults: `Read` each layer that exists, refuse a private layer setting an unmarked key, stop on a renamed `work.labels` key or a skill keyed under its old name as exit `14` would, apply the merge rule above, and carry on with the repo's real values. Nothing else is needed — no Node, no Python.

**Guard every read, resolve into a variable, then use it.** Never let a substitution reach a command flag directly — `jq -r` prints the literal string `null` for a missing key, and an empty value is silently ignored by some tools rather than matching nothing:

```sh
value=$(printf '%s' "$resolved" | jq -er '.section.key // empty' 2>/dev/null) || value=
[ -n "$value" ] || value=<documented default>
```

**Tell "off" apart from "absent".** `// empty` collapses `false` and a missing key into the same empty string, which turns a deliberately disabled mechanic into its default. Where a key may be `false`, resolve it as `select(. != null) | tostring` and test for the string afterwards.

**Snippets are POSIX `sh`.** No `[[ ]]`, no arrays, no `<<<`, and nothing that differs between GNU and BSD coreutils — the shell is whatever the user runs.

### Attended or not

**The root `attended` key says whether a human is at the terminal**, and it changes one thing: what a skill does at a step where it would otherwise **stop for an answer**. A step that never asked behaves exactly as before — **except an action that leaves the machine**, which the standing-approval rule below governs whether or not its step asked. An attended run — `true`, or the key absent — changes nothing at all. Only an explicit `false` is unattended:

```sh
# Without jq the resolver exited 10 and nothing here can read $resolved: set manual to the
# `attended` your own read of the file found — `true` or `false`, the selected profile's
# overlay applied by the merge rule above, `true` where neither sets it. A blank to fill.
manual=
if command -v jq >/dev/null 2>&1; then
  attended=true; [ "$(printf '%s' "$resolved" | jq -r '.attended == false' 2>/dev/null)" = true ] && attended=false
else
  case $manual in
  true | false) attended=$manual ;;
  *) echo "attended: no jq, and manual holds no value read from the file" >&2; exit 1 ;;
  esac
fi
```

**Without `jq`, the file decides, never the default.** A blank left unfilled stops the run rather than reading as attended — attended is the one answer that leaves an unattended session waiting for input nobody gives.

**Select it through a profile, never the base config**, which local sessions read too. No profile is built in; this is the one to copy, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`:

```json
{ "profiles": { "unattended": { "attended": false } } }
```

Because the switch is config, every client reads the same answer — unlike a client's own frontmatter, which another client ignores. Unattended, each stop resolves one way:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included although it is a file.

**An action that leaves the machine** runs unattended only under a **standing approval** covering that action, its target and its scope. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly that action and destination. A merge into the default branch and a release are **never** covered — not even where a config key would make them without asking, so a run reads the target an action actually has (a request's own base, not the one it was expected to have) before taking it. `attended: false` grants no permission by itself.

**Without such an approval the action is skipped and reported — nothing is queued or written to an inbox.** The run finishes the work that does not depend on it, and its report names the action's target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state. Wherever a skill says it acts "only after confirmation", this section is what that means unattended.

</skills-config>
