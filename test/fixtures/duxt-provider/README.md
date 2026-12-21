# Duxt provider verification

This record covers [#663](https://github.com/TitusKirch/skills/issues/663). Setup can offer a verified public Duxt skill through the ordinary optional product flow. Use of its authoring guidance still depends on the consuming site's renderer and configuration.

## Release and client evidence

| Published stable release                                                       | Peeled commit                              | Public skill                                    |
| ------------------------------------------------------------------------------ | ------------------------------------------ | ----------------------------------------------- |
| [`duxt@v0.26.0`](https://github.com/kirchDev/duxt/releases/tag/duxt%40v0.26.0) | `bdcd04e4c57ddd9b30c8ce205b5341d40bb5114c` | Absent                                          |
| [`duxt@v0.27.0`](https://github.com/kirchDev/duxt/releases/tag/duxt%40v0.27.0) | `dd827300907ed87414c9d567687f4d8148b5222b` | First release with `skills/duxt/SKILL.md`       |
| [`duxt@v0.28.0`](https://github.com/kirchDev/duxt/releases/tag/duxt%40v0.28.0) | `40977983e10c417e66d198bb1c78d20d07b70c2b` | Pinned compatibility candidate at the same path |

Verify GitHub's release state and the peeled tag, then extract each corresponding Git tree with `git archive`. With each archive extracted into its own local source, run this from a fresh Git project with skills 1.11.0 and private client and installer settings:

```sh
skills add "$source" --project --skill duxt --agent codex --copy --yes \
  --no-telemetry --no-config --no-gitignore --no-lockfile --json
diff -ur "$source/skills/duxt" .agents/skills/duxt
```

Each selective install ran in a network namespace without external access. Each installed only `<project>/.agents/skills/duxt/`. The recursive diff was empty for each release's nine files. The entry points to five references (`pages`, `navigation`, `components`, `site-configuration` and `landing`) and three examples (`new-page`, `translated-move` and `landing-edit`). The references were compared against their own release, since their versioned content differs across releases.

On Linux, Codex CLI 0.179.0 returned one enabled `duxt` in repo scope at that exact `SKILL.md` path via `skills/list` after a fresh `app-server` initialization. To check selection, start an ephemeral read-only thread against a custom provider on loopback. Send a `turn/start` with a `skill` input carrying the name and path from the listing. A local HTTP stub observed the selected entry's content in the request for each release and returned an error without running a model. Other clients, global scopes, registry installs and model behavior were outside this check.

## Renderer evidence

Use the verified `duxt@v0.28.0` installation above as the provider. Run [`prepare-site.py`](prepare-site.py) with that skill path and a private fixture directory outside `.git`. It extracts the content from all three upstream examples and supplies the surrounding site. Build separate projects with Node 26.14.0, Nuxt 4.6.4 and exact `@kirchdev/duxt` dependencies of `0.28.0`, `0.26.0` and `0.25.0`. The builds pin Nitro 2.13.6 and Vite 8.4.2, matching the release lockfile. The fixture keeps `unctx` bundled consistently for Nuxt SSR. Nitro excludes paths under `.git` from its transforms.

```sh
python3 test/fixtures/duxt-provider/prepare-site.py "$installed_duxt_skill" "$site"
cd "$site"
npm init -y
npm pkg set private=true --json
npm pkg set type=module
npm pkg set "dependencies.@kirchdev/duxt=$renderer" dependencies.nuxt=4.6.4 \
  overrides.nitropack=2.13.6 overrides.vite=8.4.2
npm install --no-audit --no-fund
NUXT_TELEMETRY_DISABLED=1 ./node_modules/.bin/nuxt build
HOST=127.0.0.1 PORT="$free_port" node .output/server/index.mjs
```

Inspect the built server's HTML and redirect responses at the routes below.

| Published skill input and check                    | Renderer 0.28.0                                                                                                                                                                                                                                                                                 | Renderer 0.26.0                             | Renderer 0.25.0                                                                                                                |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `new-page`, `pages` and `components`               | `/guides/check-service` had the frontmatter title and description, one H1, the status H2 and the rendered tip with a working Installation link.                                                                                                                                                 | Same                                        | Same                                                                                                                           |
| `translated-move` and `navigation`                 | `/guides` led to Installation. The ranked Setup entry came before unranked pages. English and German rendered their own title and fragment target at `first-run`. The two troubleshooting links resolved to those fragments. Both previous routes redirected to `first-run` within each locale. | Same                                        | Same                                                                                                                           |
| `landing-edit`, `landing` and `site-configuration` | `/` showed the Markdown hero headline, kept the frontmatter browser title and description, and linked to `/guides/arrival`. The configured Fixture guide menu linked to `/guides/install`.                                                                                                      | Same. This is the examples' named renderer. | The fixture built and the menu worked. The site served its fallback home without the Markdown hero. Defer that edit on 0.25.0. |

The candidate is eligible for separate downstream consideration in the tested Codex project scope and matching 0.28.0 renderer fixture. For other renderer versions, establish the affected rules against that release before editing. The older compatibility cases are limited to the behaviors exercised here. Browser interaction, production deployments, companion layers and additional renderer versions remain unverified. Editorial structure and conventions remain with `write-docs`.

## Binding and offline recovery

In a disposable sibling scope, declare an optional external `duxt` provider using the dependency contract. Run `check-dependencies.sh <fixture> --optional duxt --scope <project>/.agents/skills` and retain its output. Verify the SHA-256 of every reachable file against a manifest computed from the pinned archive. Before using the provider, run the same command with `--recheck "$binding"` and compare every file to the original manifest again. The generic resolver binds the external entry. The release comparison supplies the version and reference proof.

In a network namespace without external access, a complete provider bound and rechecked with either one root or two links to the same installation. Missing and wrongly named installs, two distinct candidate roots, missing version proof and an incompatible reference version all deferred. Replacement at a new path and changes to the entry failed the original binding. Removing or changing `references/components.md` or `examples/landing-edit.md` failed the original manifest. Missing offline evidence produced a deferral without contacting the source.

Recover by selecting one scope, verifying or obtaining the exact stable artifact, and confirming a selective manual install or reuse there before starting a new binding. Preserve working copies. For immediate authoring, use the existing `write-docs` route and the resolved renderer's verified rules. The official exports from `pnpm skills:sync --standalone <dir>` and `pnpm skills:sync --shared-config <dir>` both bound and rechecked `write-docs` without any Duxt provider. Both carry the same authoring instructions. The standalone export uses the bundled resolver and the shared export resolves it from the shared core.
