# Contributing to skills

Thanks for contributing! 🛠️ This covers what you need to get a PR landed. The project follows the [Contributor Covenant](CODE_OF_CONDUCT.md).

## Reporting issues

- **Bug** → [bug report](https://github.com/TitusKirch/skills/issues/new?template=bug_report.yml) · **feature or new skill** → [feature request](https://github.com/TitusKirch/skills/issues/new?template=feature_request.yml).
- **Questions, ideas, maybe-bugs** → the [Discord forum](https://discord.kirch.dev/).
- **Security** → never a public issue; follow [SECURITY.md](SECURITY.md).

## Setup

Use Node **26+** and the **pnpm 12** version pinned in `package.json`. Start from the integration branch.

```bash
git clone --branch dev https://github.com/TitusKirch/skills.git
cd skills
pnpm install --frozen-lockfile   # also sets up Husky
```

**Agent instructions live in [`AGENTS.md`](AGENTS.md) alone.** If an agent ignores the conventions, look for a `CLAUDE.md` or `CLAUDE.local.md` first: [Development](https://tituskirch-skills.duxt.page/contributing/development#give-agents-their-instructions).

The maintainer pages on [tituskirch-skills.duxt.page](https://tituskirch-skills.duxt.page/contributing/development) hold the details: [Development](https://tituskirch-skills.duxt.page/contributing/development), [Add or change a skill](https://tituskirch-skills.duxt.page/contributing/add-a-skill), [Branches and releases](https://tituskirch-skills.duxt.page/contributing/releases) and [The website](https://tituskirch-skills.duxt.page/contributing/website).

## Adding a skill

[Choose the owner first](docs/99.adr/0077-keep-product-skills-with-the-products-they-describe.md). If a product release can change the commands, setup or migration steps, contribute that skill to the product repository. Keep cross-product workflows and editorial policy here. For mixed tasks, [delegate the product step](docs/10.contributing/7.product-skills.md).

1. Create `skills/<category>/<skill-name>/SKILL.md` — category `repo/`, `work/`, `docs/` or `meta/`; frontmatter contract in [`skills/README.md`](skills/README.md).
2. Run `pnpm skills:sync`, which regenerates every derived file. Never hand-edit them; `pnpm skills:check` fails on drift.
3. Run `pnpm skills:sync --size-report`. Cover growth separately in the standalone and shared installations. Each budget increase needs a maintainer-approved issue naming the extra bytes. The counted `SKILL.md` limit stays at 20,000 bytes. See [Size](skills/README.md#size) for shrink-only limits and the comparison target.
4. Try it with `pnpm skills:link`, then run `pnpm verify`.
5. Commit as `feat(<skill-name>): add skill`.

## Checks

Run `pnpm verify` before every push. CI checks the merge candidate with the same command for PRs to `dev`. Run the affected slow tests from [test/run.ts](test/run.ts) when you change a script, for example `node --test test/prune-adrs.test.ts` for the ADR rewrite script.

CI runs `pnpm verify:full` after merging to `dev` and on PRs to `main`. Use `pnpm check:fix` for formatting and lint fixes. The checks outside the gate (`pnpm skills:conformance`, `pnpm containers:audit` and the optional probes inside `pnpm test:full`) are on the [Development](https://tituskirch-skills.duxt.page/contributing/development#run-the-checks-outside-the-gate) page.

A new test has to answer one question: which realistic failure gets through without it, and why does no other test catch it? The same goes for an eval case. A skill needs about five, more only with a reason.

## Branching, commits, releases

- **Branch off `dev`, target `dev`.** `main` only takes the `dev → main` rollup PR.
- **Conventional Commits**, scoped by skill (`fix(write-readme): …`); breaking changes as `feat!:` or a `BREAKING CHANGE:` footer. Husky runs commitlint and formats staged files — never `--no-verify`.
- **One concern per PR.** Use the [PR template](.github/pull_request_template.md) to record the commands you ran and any checks you skipped. Give the PR a Conventional Commit title. `dev` requires signed commits and a green `CI / Gate` on the ready PR.
- **bumpthis** turns `feat:`/`fix:` into the version bump and CHANGELOG once the rollup reaches `main`. After a release, merge `main` back into `dev`: [Branches and releases](https://tituskirch-skills.duxt.page/contributing/releases).

By contributing, you agree your contributions are licensed under the [MIT License](LICENSE).
