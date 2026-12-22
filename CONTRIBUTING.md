# Contributing to skills

Thanks for contributing! 🛠️ This covers what you need to get a PR landed. The project follows the [Contributor Covenant](CODE_OF_CONDUCT.md).

## Reporting issues

- **Bug** → [bug report](https://github.com/TitusKirch/skills/issues/new?template=bug_report.yml) · **feature or new skill** → [feature request](https://github.com/TitusKirch/skills/issues/new?template=feature_request.yml).
- **Questions, ideas, maybe-bugs** → the [Discord forum](https://discord.kirch.dev/).
- **Security** → never a public issue; follow [SECURITY.md](SECURITY.md).

## Setup

Node **26+** and **pnpm 12** (pinned in `package.json`):

```bash
git clone https://github.com/TitusKirch/skills.git
cd skills
pnpm install   # also wires the husky hooks
```

**Agent instructions live in [`AGENTS.md`](AGENTS.md) alone.** If an agent ignores the conventions, look for a `CLAUDE.md` or `CLAUDE.local.md` first: [Development](https://tituskirch-skills.duxt.page/contributing/development#give-agents-their-instructions).

The maintainer pages on [tituskirch-skills.duxt.page](https://tituskirch-skills.duxt.page/contributing/development) hold the details: [Development](https://tituskirch-skills.duxt.page/contributing/development), [Add or change a skill](https://tituskirch-skills.duxt.page/contributing/add-a-skill), [Branches and releases](https://tituskirch-skills.duxt.page/contributing/releases) and [The website](https://tituskirch-skills.duxt.page/contributing/website).

## Adding a skill

1. Create `skills/<category>/<skill-name>/SKILL.md` — category `repo/`, `work/`, `docs/` or `meta/`; frontmatter contract in [`skills/README.md`](skills/README.md).
2. Run `pnpm skills:sync`, which regenerates every derived file. Never hand-edit them; `pnpm skills:check` fails on drift.
3. Pay for its size: the total of all skills may not rise, and its `SKILL.md` stays under 20,000 bytes. The same holds for a change to an existing skill: [Size](skills/README.md#size).
4. Try it with `pnpm skills:link`, then run `pnpm verify`.
5. Commit as `feat(<skill-name>): add skill`.

## Checks

`pnpm verify` is the gate — `check` + `skills:check` + `typecheck` + `test` — and CI runs the same command. `pnpm verify:full` adds the slow tests, which CI runs after the merge. Changed a script? Run its own slow test file before the PR. `pnpm check:fix` applies the linters' fixes. The checks outside the gate (`pnpm skills:conformance`, `pnpm containers:audit` and the optional probes inside `pnpm test:full`) are on the [Development](https://tituskirch-skills.duxt.page/contributing/development#run-the-checks-outside-the-gate) page.

A new test has to answer one question: which realistic failure gets through without it, and why does no other test catch it? The same goes for an eval case. A skill needs about five, more only with a reason.

## Branching, commits, releases

- **Branch off `dev`, target `dev`.** `main` only takes the `dev → main` rollup PR.
- **Conventional Commits**, scoped by skill (`fix(write-readme): …`); breaking changes as `feat!:` or a `BREAKING CHANGE:` footer. Husky runs commitlint and formats staged files — never `--no-verify`.
- **One concern per PR.**
- **release-please** turns `feat:`/`fix:` into the version bump and CHANGELOG once the rollup reaches `main`. After a release, merge `main` back into `dev`: [Branches and releases](https://tituskirch-skills.duxt.page/contributing/releases).

By contributing, you agree your contributions are licensed under the [MIT License](LICENSE).
