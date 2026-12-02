# Changelog

## [0.30.0](https://github.com/TitusKirch/skills/compare/v0.29.0...v0.30.0) (2026-12-02)


### Features

* let a paired run add to a case's record ([bc4f3bc](https://github.com/TitusKirch/skills/commit/bc4f3bc09e3ef26c983a3d657b383a394d5b8749))
* let an eval case call the skill by name ([c1ac52e](https://github.com/TitusKirch/skills/commit/c1ac52eb862eb541843cc4a42e2566d039f60f8d))
* let an eval case demand that the skill stays out ([cab2570](https://github.com/TitusKirch/skills/commit/cab257091cc53fd8578cad5474351ee38e747e6c))
* let an eval case leave a skill out, and a run release its own locks ([80486f0](https://github.com/TitusKirch/skills/commit/80486f0921a874757daa59391ca751bd7f750195))
* **maintain-repo:** add skill that runs the maintenance skills as one pass ([97514a9](https://github.com/TitusKirch/skills/commit/97514a933911d3d8a9711c04897bc81ddd69739b))
* run eval cases as pairs against a real client ([0a57ea1](https://github.com/TitusKirch/skills/commit/0a57ea19f3b72c34b377447f912558844e172b8c))
* ship a runner for the repo's checks, and name the halt when none can be made ([0077ba1](https://github.com/TitusKirch/skills/commit/0077ba1aa38b4629dbec3bee1543a347885957f0))
* ship the work loop's lock as a script ([e84120e](https://github.com/TitusKirch/skills/commit/e84120e87dfaa233398f142bdae9386a2afb60dc))
* **skills:** add write-adr and prune-adrs and lock work-loop issues and trees ([#305](https://github.com/TitusKirch/skills/issues/305)) ([a4fc5b3](https://github.com/TitusKirch/skills/commit/a4fc5b34c9c1bb78f2c95a615a79676fc4b88478))
* **skills:** give the work loops a reading map into their references ([b5d3644](https://github.com/TitusKirch/skills/commit/b5d3644e78496a18f3ba9bb7630923ce4a07edcb))
* **skills:** shorten nine descriptions and the plan and report blocks ([3531c92](https://github.com/TitusKirch/skills/commit/3531c927d312edf12195c67ed6757beb1ff1faae))
* **write-agent-instructions:** add skill that keeps AGENTS.md minimal ([57da18f](https://github.com/TitusKirch/skills/commit/57da18f7edb7d98b666b0b4bdf49025fe8dc8d38))
* **write-readme:** catalogue an Inspiration section ([c4e1dee](https://github.com/TitusKirch/skills/commit/c4e1deeda4fe18222f678b8c723b29cd6d2613b2))


### Bug Fixes

* align the plugin version with the release and check it on the promotion tree ([ae706db](https://github.com/TitusKirch/skills/commit/ae706dbd5860ba53ada66d6bc2df5c76947faa89))
* **atomic-commit:** commit beside foreign staging, under a caller, by the hook's real limits ([376a268](https://github.com/TitusKirch/skills/commit/376a26885cd3a5113fa50d4a4a8be0f22ec6c82d))
* **atomic-commit:** leave somebody else's staged hunks staged ([bd8ec9e](https://github.com/TitusKirch/skills/commit/bd8ec9e5b6e91a83f3fe96bad37b5e638010467c))
* bind an approval to the revision it was given for, and stop before the claim ([f740a3d](https://github.com/TitusKirch/skills/commit/f740a3d711cdf443bc35d1273adc632605ce8e58))
* bind what the work loop reads to the issue, the round and the head ([7e10a2d](https://github.com/TitusKirch/skills/commit/7e10a2d13167acd013ee3e8d81b363e02b3013da))
* bring seven outdated statements in line with what they describe ([e1f0a4f](https://github.com/TitusKirch/skills/commit/e1f0a4fc004b278fd021d3b7cc7b0d48bc5cec3c))
* check every text file out with LF and read CRLF where it still arrives ([ab5602f](https://github.com/TitusKirch/skills/commit/ab5602f9f5f5aaca0a9e11f998d43e1532dcbde7))
* count only what a run did where a fixture moves the world itself ([a0fb5a3](https://github.com/TitusKirch/skills/commit/a0fb5a30435cc926b0be0c78ca148a45e07284ae))
* do not start a unit skill on a remark that an issue is waiting ([8c2ccc7](https://github.com/TitusKirch/skills/commit/8c2ccc78494bd34970c8f4d822d0d2b5ea9d82d9))
* fail the conformance check when the container fails after its verdicts ([3ddb6f5](https://github.com/TitusKirch/skills/commit/3ddb6f5d729c2f0dbc9951648d843722ad8b184a))
* find a mirrored block by its own lines, and compare code line by line ([611d88f](https://github.com/TitusKirch/skills/commit/611d88f85a79b547213d29eb7adeee62ddcb9e58))
* give the read-only skills their reads back without a way to write ([2991160](https://github.com/TitusKirch/skills/commit/2991160aa308f2d02eba40bd7cab015ba6746d01))
* give the stale window a number, and close the gaps around a lease ([36ae16c](https://github.com/TitusKirch/skills/commit/36ae16c44bf6ec7b3d1be6fe0782af59f6a812b0))
* grant the GitLab reads as the commands the CLI can run ([19676ed](https://github.com/TitusKirch/skills/commit/19676ed658ff584203a3facc70018f03b3199e67))
* **handoff:** never commit work in flight onto the base branch ([85f8ce5](https://github.com/TitusKirch/skills/commit/85f8ce565559447d155a82ce4c1f7acd45b37cab))
* **issue:** claim the next local number by the number, and count in decimal ([c1dc070](https://github.com/TitusKirch/skills/commit/c1dc0703d801575b75ce020c2d48c93f2940b95d))
* **issue:** never pick a lifecycle label unasked ([eaded8d](https://github.com/TitusKirch/skills/commit/eaded8d62112e85bc67330ed4359f7f022a90ec5))
* **issue:** stop on a store that cannot be written, and publish only a whole issue ([d3963e4](https://github.com/TitusKirch/skills/commit/d3963e453e5f5999f8b6d833a7b69d6e7fc61f5b))
* keep an eval run out of the home directory of whoever started it ([29a5c8d](https://github.com/TitusKirch/skills/commit/29a5c8db2c9596a06679e41550d170dc4b2234ae))
* let a later editor vouch for their own change only, and read the history as it is ([b152451](https://github.com/TitusKirch/skills/commit/b152451a7897fb26e3908bc05cc708c713a918d2))
* let a reworded category description register as README drift ([da27b87](https://github.com/TitusKirch/skills/commit/da27b87fd1bbb779ca8d505f3db041e7ff9baaf7))
* let a skill that writes nothing pre-approve nothing that can write a file ([40827df](https://github.com/TitusKirch/skills/commit/40827df17f6557c75d4b03713f9ccc669f47b0b3))
* let a skill's own config resolver run in the with-skill arm ([bdf7758](https://github.com/TitusKirch/skills/commit/bdf7758f3c24078ff83bb79a66f125faa4319145))
* link only over links this checkout owns, and stop on a failed discovery ([2e12736](https://github.com/TitusKirch/skills/commit/2e12736fb0b995d8a0cb8c5451aea876709b7af0))
* **maintain-repo:** let the pass commit, say what happens unasked, and stop without a gate ([113be0f](https://github.com/TitusKirch/skills/commit/113be0f1f834c83f9532d02e42bf01295820434c))
* **maintain-repo:** read the base's distance by name, in one command that is the same everywhere ([9fc9337](https://github.com/TitusKirch/skills/commit/9fc9337c763e982354d493a91d81e9fa5fe63eba))
* **maintain-repo:** stop pre-approving git log and git rev-list ([db9abac](https://github.com/TitusKirch/skills/commit/db9abacfe4bca17b1b78bfe9012fae9122b54ab0))
* make the config resolver refuse a file that is not one JSON object ([8ce7dd0](https://github.com/TitusKirch/skills/commit/8ce7dd023e98baed25561c4d2975002e4d498123))
* make the conformance script reach a verdict or fail, and pin what it installs ([0c7d80f](https://github.com/TitusKirch/skills/commit/0c7d80fad4504528d938517d84d87640247298bb))
* **merge-deps:** name the field that proves the bot's authorship ([5bc74f4](https://github.com/TitusKirch/skills/commit/5bc74f4f38a8c7eff38947bf77b30dbfd819f1fc))
* **merge-deps:** tier a request by its diff, and call a merge a merge only once it is one ([f120e26](https://github.com/TitusKirch/skills/commit/f120e26984926e7be2ac923df7eb1a88a639a48f))
* pass staged paths to the hook's tools as separate arguments ([c970d68](https://github.com/TitusKirch/skills/commit/c970d68b5f2d3fa5d20479302f0113c8aba8e266))
* pre-approve a forge request only as one exact command ([463e25a](https://github.com/TitusKirch/skills/commit/463e25a2968b9d8652356e3715826e37897efe92))
* prove whose a linked skill is from the link itself ([bbad73b](https://github.com/TitusKirch/skills/commit/bbad73b965bcbf39941b0137a25f00a93dd82df3))
* **prune-adrs:** close four ways a run looked finished without being so ([a0be985](https://github.com/TitusKirch/skills/commit/a0be985f5dbad1f6b277f55b0200454dc2378bb1))
* **prune-adrs:** keep a CRLF file's line endings and its link targets ([2be05ad](https://github.com/TitusKirch/skills/commit/2be05ad6fae25ff5c6a800c1cbfe9a905b7679ba))
* **prune-adrs:** never report a run as clean that did not finish its reading ([5a2492a](https://github.com/TitusKirch/skills/commit/5a2492a2e3b9ba8d1cc5ffa236057a3e85b1e184))
* **prune-branches:** count a branch as merged only at the head its request merged ([e156e29](https://github.com/TitusKirch/skills/commit/e156e295b202d044a0981b0422efdf0a0d2c36c4))
* refuse duplicate skill names and folded descriptions ([bbed14d](https://github.com/TitusKirch/skills/commit/bbed14dc5febf5dcb450e50f8ac1e588146dac5f))
* **release:** bind the promotion and the release pull request before using them ([27e2cc2](https://github.com/TitusKirch/skills/commit/27e2cc244c190042481082b877fe44bd0a61b303))
* **release:** read the last tag from the release branch and report the flow-back ([eea73c9](https://github.com/TitusKirch/skills/commit/eea73c950a492c0ca9725c2d176a7d70d610961c))
* **release:** say in the validation step which tag the bump is measured from ([245e552](https://github.com/TitusKirch/skills/commit/245e552df95f1a29d3a4a96bb5395f7c278c22c1))
* **release:** start the release window at the last release, not the nearest tag ([92510b8](https://github.com/TitusKirch/skills/commit/92510b8fd293a154d09da596e280e48a86d6f7c4))
* scan the renderer a container audit built, by its own tag and id ([d1ab1f8](https://github.com/TitusKirch/skills/commit/d1ab1f89465b371a3ce3a29945142c39a9e8edd5))
* **skills:** bind a review verdict to its head, and ignore same-named fork PRs ([c1a913b](https://github.com/TitusKirch/skills/commit/c1a913be108b853dfbbf3ec18717028a0052a45a))
* **skills:** close six gaps the per-skill review named ([c0b9a90](https://github.com/TitusKirch/skills/commit/c0b9a9094e4edc97d0146b9d4a1506d981071f4f))
* **skills:** let a queue preview take no lock and write nothing ([edfc244](https://github.com/TitusKirch/skills/commit/edfc24498c7cf4eed49b89b29a5c0881a93eb6ea))
* **skills:** make two conditional instructions say what they skip ([fe6cf6d](https://github.com/TitusKirch/skills/commit/fe6cf6d7ba74e9ca4d7d0fc6fc30bfc354a3d4f5))
* **skills:** point every section link at a heading that exists ([ecbd262](https://github.com/TitusKirch/skills/commit/ecbd262d513430cb3b9829339d97a549ea4cb177))
* **skills:** read the whole issue and request queue, not the first 30 rows ([7a25db9](https://github.com/TitusKirch/skills/commit/7a25db90309c24b317be363d68bdd015e65c4859))
* start a queue only on a request that names its loop ([b881d1d](https://github.com/TitusKirch/skills/commit/b881d1df5c440666a39696bfdbcd53fd6db68874))
* stop pre-approving push and branch, and deny a force flag in any position ([165825f](https://github.com/TitusKirch/skills/commit/165825fff66f01236f6e2485c5695763d1de71c3))
* **update-deps:** keep the fixture trees out of what an installer copies ([e933d64](https://github.com/TitusKirch/skills/commit/e933d64fa4f6a9b6a98206093c74a9dee37b4aeb))
* **update-deps:** store eval fixture skills as SKILL.md.fixture ([e555151](https://github.com/TitusKirch/skills/commit/e555151296de46e1ba43bc857222329c81ab96aa))
* **validate-skills:** bring the client matrix to Cursor's and OpenCode's current docs ([eb9a2e8](https://github.com/TitusKirch/skills/commit/eb9a2e8b4406cf62888c426e871eb33cf5c4c88b))
* version the Claude plugin with the release ([5502104](https://github.com/TitusKirch/skills/commit/5502104c4f850daf0d9c185dfeb981971766af9b))
* **vhs-demo:** render as the caller, and report instead of committing ([53d8bf1](https://github.com/TitusKirch/skills/commit/53d8bf1d2489aa90e3089af4f8855e10485e5643))
* **vhs-demo:** require the frame check after an edit that changes the demo ([b924f24](https://github.com/TitusKirch/skills/commit/b924f24103171ffa6fe322fb161bfceef8aaf8f4))
* **work-implement:** say which client and version the statement about a spawn's effort is for ([c7c0ebf](https://github.com/TitusKirch/skills/commit/c7c0ebfb1144a51d816306639cf5897ecb000c4e))
* **work-review:** count only checks from runs started after the un-draft ([7019d09](https://github.com/TitusKirch/skills/commit/7019d0952e1ad0cdfadc6215af39f7c96d9af8eb))
* **write-adr:** find a record's index row by any link form, and count the tree mid-renumbering ([e892b56](https://github.com/TitusKirch/skills/commit/e892b56b749a2041ee7d93679cc9802f29919920))
* **write-agent-instructions:** delete a client's file only where its loading is shown ([807cecc](https://github.com/TitusKirch/skills/commit/807ceccea132ef7b6c3fe2a211545ca7ac968641))
* **write-agent-instructions:** print the inventory as three commands it may run unasked ([076e870](https://github.com/TitusKirch/skills/commit/076e870d0ed7610091728d4a06474a914fb76895))
* **write-docs:** ask before removing another generator's frontmatter or moving a URL ([c571846](https://github.com/TitusKirch/skills/commit/c571846f2bba03719982786fe02eb0a741c20173))
* **write-docs:** keep counts of what the repo holds out of a page ([d75d082](https://github.com/TitusKirch/skills/commit/d75d08287f94baf89bcb5cf1b3501cadba21d0d6))
* **write-docs:** report a count of what the repo holds when reconciling ([44f0749](https://github.com/TitusKirch/skills/commit/44f0749ad8c25906a3c1e03b79a6d34e7205e2b8))
* **write-readme:** read licence and holder from the repo, and say whose house style it is ([95054d2](https://github.com/TitusKirch/skills/commit/95054d21beaba8e8d282b851756f0fc1a299b8af))

## [0.29.0](https://github.com/TitusKirch/skills/compare/v0.28.1...v0.29.0) (2026-10-24)


### Features

* **issue:** pick the Linear server by its connected workspace ([2fefbcb](https://github.com/TitusKirch/skills/commit/2fefbcbe91e1ffcf00e7e6ad34863835846555cd))
* **refine-issue:** pick the Linear server by its connected workspace ([6d9ffdb](https://github.com/TitusKirch/skills/commit/6d9ffdbb6a41da83ab290105392227c1c02b4007))
* **skills:** add an optional linear.workspace config key ([7d7c1ae](https://github.com/TitusKirch/skills/commit/7d7c1ae377910b0176cde5b7a62eb878f1e7fb20))
* **tituskirch-skills-config:** set up and check linear.workspace ([8e2d116](https://github.com/TitusKirch/skills/commit/8e2d1163596aa9128955a4fd0aea9219b7ccb5af))
* **work-implement:** pick the Linear server by its connected workspace ([ae7248f](https://github.com/TitusKirch/skills/commit/ae7248fa4698cf301af2a3478010fe9bb6623d13))
* **work-review:** pick the Linear server by its connected workspace ([19b820e](https://github.com/TitusKirch/skills/commit/19b820e4f1f55b0ac244f22eb67b707f7ad5a70f))

## [0.28.1](https://github.com/TitusKirch/skills/compare/v0.28.0...v0.28.1) (2026-10-20)


### Bug Fixes

* **work-review:** pass the review label to jq as data ([d8f131c](https://github.com/TitusKirch/skills/commit/d8f131c0102994b3c43253a437d59b84dcc4da1b))

## [0.28.0](https://github.com/TitusKirch/skills/compare/v0.27.0...v0.28.0) (2026-10-12)


### Features

* **vhs-demo:** support docs media destinations ([c8a1c52](https://github.com/TitusKirch/skills/commit/c8a1c52f1a0e408dd723bb8c68a1458722205e86)), closes [#285](https://github.com/TitusKirch/skills/issues/285)
* **write-docs:** define reproducible media contract ([ef9f8ee](https://github.com/TitusKirch/skills/commit/ef9f8eebc0ce10f1eba9344f6165658cef4564ec)), closes [#285](https://github.com/TitusKirch/skills/issues/285)

## [0.27.0](https://github.com/TitusKirch/skills/compare/v0.26.0...v0.27.0) (2026-10-12)


### Features

* **update-deps:** cover runtimes and pinned ci tools ([864ea63](https://github.com/TitusKirch/skills/commit/864ea63d9cd8e73ca1c1533387eb0a8fb0540b1d))
* **update-deps:** support java and project skills in monorepos ([5184862](https://github.com/TitusKirch/skills/commit/5184862c8be5d353e4a29ba9274be7005ca1a6f2))


### Bug Fixes

* **merge-deps:** bind merges to the verified commit ([490e54f](https://github.com/TitusKirch/skills/commit/490e54f9a4181e926d00217a53561ef1b29c07f5))
* **release:** bind merges to the approved commit ([e6339b5](https://github.com/TitusKirch/skills/commit/e6339b527dbd36d63fcee71e29a3108c8109e320))
* **skills:** bind linear actions to the selected repository ([1b40119](https://github.com/TitusKirch/skills/commit/1b40119d012753a8031310219a811d4527975508))
* **skills:** isolate verification from operator credentials ([dacaf3e](https://github.com/TitusKirch/skills/commit/dacaf3e0ff38dc832813030558900dd1b7747d57))
* **skills:** restrict local tracker state reads to frontmatter ([705ba5b](https://github.com/TitusKirch/skills/commit/705ba5beae648168d98d036b907b2d39ed9323c8))
* **skills:** use the native pull request CI badge ([1db1a3d](https://github.com/TitusKirch/skills/commit/1db1a3d123bed79aca4b572c15e4ef65796c55ba))
* **vhs-demo:** harden the headless renderer ([09e3f71](https://github.com/TitusKirch/skills/commit/09e3f712bdd02a59cb4cc21bad0dc340ec061ff0))
* **work-implement-queue:** remove a worker's worktree once its work is pushed ([89ac27b](https://github.com/TitusKirch/skills/commit/89ac27b964f91a48a089cbd51135cb70e625d34e))

## [0.26.0](https://github.com/TitusKirch/skills/compare/v0.25.0...v0.26.0) (2026-09-13)


### Features

* **skills:** support OpenCode work queues ([a33c89f](https://github.com/TitusKirch/skills/commit/a33c89f3ac72bd9c90ca9cba1c5261fe0b8888fe))


### Bug Fixes

* **ci:** let the global OpenCode install run its postinstall ([969c864](https://github.com/TitusKirch/skills/commit/969c864604a9edf6fe4e097f64731bc26a19c5cc))
* **ci:** trigger the OpenCode check on the modules its test imports ([1efca4e](https://github.com/TitusKirch/skills/commit/1efca4e4a1d000481bab76f4f37cd9d3d90726c2))
* **skills:** correct the codex policy match examples ([fc2534b](https://github.com/TitusKirch/skills/commit/fc2534b18ad9f2fb9840aa7fc3ba19c5556919dd))
* **skills:** fail on an explicitly named profile the config lacks ([597f29b](https://github.com/TitusKirch/skills/commit/597f29b9d92b3c7d673f7fe2072e001efc922b3e))

## [0.25.0](https://github.com/TitusKirch/skills/compare/v0.24.0...v0.25.0) (2026-09-08)


### Features

* **decide:** add a skill that puts open decisions in a dialog ([7f66b1c](https://github.com/TitusKirch/skills/commit/7f66b1c06679720f21ac3ad91179204f87a11e14)), closes [#283](https://github.com/TitusKirch/skills/issues/283)


### Bug Fixes

* **skills:** name decide as the third grillWith consumer ([7c5d658](https://github.com/TitusKirch/skills/commit/7c5d658ba69cc77eaa0483b14f3e25ac02254428)), closes [#283](https://github.com/TitusKirch/skills/issues/283)

## [0.24.0](https://github.com/TitusKirch/skills/compare/v0.23.0...v0.24.0) (2026-09-07)


### ⚠ BREAKING CHANGES

* move to pnpm 12
* this repository now requires pnpm 12.

### Features

* **ci:** call the central workflow bodies instead of copying them ([5e6ce71](https://github.com/TitusKirch/skills/commit/5e6ce71997cc8027d1a2c2032fa718401c6c7fb9))
* **write-docs:** add an opt-in duxt rendering mode ([#280](https://github.com/TitusKirch/skills/issues/280)) ([1e1ee99](https://github.com/TitusKirch/skills/commit/1e1ee996c9fa7757e1494202b547faee776a709f))
* **write-docs:** maintain a multi-locale docs tree ([#279](https://github.com/TitusKirch/skills/issues/279)) ([ffc3008](https://github.com/TitusKirch/skills/commit/ffc3008be39115b27a4d23b77631437f1d7a0fbf))
* **write-docs:** widen the package preset with two conditional sections ([#276](https://github.com/TitusKirch/skills/issues/276)) ([0741a5c](https://github.com/TitusKirch/skills/commit/0741a5cbab00458ea575b976dbc85425817ebe8c))
* **write-readme:** catalogue four recurring section emojis ([#278](https://github.com/TitusKirch/skills/issues/278)) ([9a695b1](https://github.com/TitusKirch/skills/commit/9a695b16fed939b76e0d7357a4cf368e65ea2247))


### Bug Fixes

* **ci:** pin the workflow bodies to v0.2.0 and drop paths-ignore ([3a0a36b](https://github.com/TitusKirch/skills/commit/3a0a36b6ef92693fb6ab3191d8441a189aa75332))
* **ci:** pin the workflow bodies to v0.5.0 ([af673eb](https://github.com/TitusKirch/skills/commit/af673ebdabe56b984e5dcbd2a5d8c3b057623b8e))
* **ci:** pin the workflow bodies to v0.7.0 ([69bc594](https://github.com/TitusKirch/skills/commit/69bc5940db74d7ab67af83253df3d015e3e5b8e6))
* **write-readme:** close the gap report to the three kinds it declares ([#277](https://github.com/TitusKirch/skills/issues/277)) ([741f023](https://github.com/TitusKirch/skills/commit/741f02329641b23f4382b0839d53107a69e4cea5))


### Reverts

* go back to pnpm 11.25.0 ([467450c](https://github.com/TitusKirch/skills/commit/467450ca354737fe701b379d8cc17f63cc058ef9))


### Miscellaneous Chores

* move to pnpm 12 ([ce61f24](https://github.com/TitusKirch/skills/commit/ce61f249cfd79421bccf22de5b7c9476ff9242fc))
* move to pnpm 12 ([32f2a86](https://github.com/TitusKirch/skills/commit/32f2a86fb75a7aecd9f2b9aefafbbc03cff57406))

## [0.23.0](https://github.com/TitusKirch/skills/compare/v0.22.0...v0.23.0) (2026-09-01)


### Features

* **write-gitignore:** add the skill that drives gitignore-sync ([b0569bf](https://github.com/TitusKirch/skills/commit/b0569bfe4cf884781099f5ebd54f5674c74d8a85)), closes [#257](https://github.com/TitusKirch/skills/issues/257)


### Bug Fixes

* **write-gitignore:** enumerate the fourth repository.status value ([4899534](https://github.com/TitusKirch/skills/commit/489953464c55cb1c3dd08a7e49ba123986829b88)), closes [#257](https://github.com/TitusKirch/skills/issues/257)
* **write-gitignore:** grant the commands the mandatory verification runs ([c061fcb](https://github.com/TitusKirch/skills/commit/c061fcb5f09e71ee82e3f27b8d436e3da6cfa6ef)), closes [#257](https://github.com/TitusKirch/skills/issues/257)
* **write-gitignore:** ground the smothered example in a template that produces it ([83c740e](https://github.com/TitusKirch/skills/commit/83c740e6269aad73d9e92e60bb437f98c9fabba9)), closes [#257](https://github.com/TitusKirch/skills/issues/257)
* **write-gitignore:** make repository.status complete where the modes turn on it ([78d0c8b](https://github.com/TitusKirch/skills/commit/78d0c8bd7b01172ede91947200cae13a7b757030)), closes [#257](https://github.com/TitusKirch/skills/issues/257)
* **write-gitignore:** make the behaviour-verification snippets run as written ([cf203a2](https://github.com/TitusKirch/skills/commit/cf203a25d7da4bd57052253a203b7eb5a4910b2c)), closes [#257](https://github.com/TitusKirch/skills/issues/257)

## [0.22.0](https://github.com/TitusKirch/skills/compare/v0.21.0...v0.22.0) (2026-08-27)


### Features

* **refine-issue:** add the GitLab tracker recipe ([3eaa48c](https://github.com/TitusKirch/skills/commit/3eaa48c1ff4babe6d50c7e9a3d03072cd9bb7ac7)), closes [#250](https://github.com/TitusKirch/skills/issues/250)

## [0.21.0](https://github.com/TitusKirch/skills/compare/v0.20.0...v0.21.0) (2026-08-27)


### Features

* **refine-issue:** add the local tracker recipe ([be1ce6f](https://github.com/TitusKirch/skills/commit/be1ce6fea3343180c136a3616e1084fecae6ef1c)), closes [#249](https://github.com/TitusKirch/skills/issues/249)

## [0.20.0](https://github.com/TitusKirch/skills/compare/v0.19.0...v0.20.0) (2026-08-27)


### Features

* **write-docs:** bound an ADR's body to what stays true ([4167524](https://github.com/TitusKirch/skills/commit/416752417b0959f1f20d64269af2e3fba46531ef)), closes [#244](https://github.com/TitusKirch/skills/issues/244)
* **write-docs:** let an imported ADR be split on entry ([409cee4](https://github.com/TitusKirch/skills/commit/409cee410bb19c9a74062d31d989f03c5665eacd)), closes [#246](https://github.com/TitusKirch/skills/issues/246)


### Bug Fixes

* **skills:** keep an unreadable lock record from evicting a live drain ([78c7fbd](https://github.com/TitusKirch/skills/commit/78c7fbdfac1052034d6ebb139b2b3df544842337)), closes [#247](https://github.com/TitusKirch/skills/issues/247)

## [0.19.0](https://github.com/TitusKirch/skills/compare/v0.18.0...v0.19.0) (2026-08-26)


### Features

* **prune-branches:** trim the body under the advisory size budget ([57d23e0](https://github.com/TitusKirch/skills/commit/57d23e040a3ece3e96cd18f72135273121e35de8)), closes [#240](https://github.com/TitusKirch/skills/issues/240)
* **skills:** move per-skill rationale out of the shipped mechanics ([25bc8e7](https://github.com/TitusKirch/skills/commit/25bc8e7b73a1cbb40d356b7247159c59e8a0649e)), closes [#239](https://github.com/TitusKirch/skills/issues/239)
* **skills:** move the tracker recipes into branch files ([f07f6b8](https://github.com/TitusKirch/skills/commit/f07f6b808924689b60401f69076dabc0a3cfd03f)), closes [#238](https://github.com/TitusKirch/skills/issues/238)
* **skills:** read a skill's branch files as prose it drives ([443b509](https://github.com/TitusKirch/skills/commit/443b509544474c897895aed7fa8de3ef76cfaf86)), closes [#238](https://github.com/TitusKirch/skills/issues/238)
* **skills:** state the occasion in each reference pointer ([f31fae4](https://github.com/TitusKirch/skills/commit/f31fae40547eae6f68e41c29e0b8c1797a83fd1f)), closes [#242](https://github.com/TitusKirch/skills/issues/242)
* **update-deps:** add container images as a fifth ecosystem ([5aa9c82](https://github.com/TitusKirch/skills/commit/5aa9c8225049a23d554cfc8896a8e2ec4a6c2185)), closes [#233](https://github.com/TitusKirch/skills/issues/233)
* **update-deps:** add GitHub Actions refs as a sixth ecosystem ([3279f6f](https://github.com/TitusKirch/skills/commit/3279f6fb15cbb453f11274021309c049538f900b)), closes [#234](https://github.com/TitusKirch/skills/issues/234)
* **update-deps:** add GitLab CI references as a seventh ecosystem ([0ada66c](https://github.com/TitusKirch/skills/commit/0ada66c55da06fa5c2fb9278db071f3e2ef90eab)), closes [#235](https://github.com/TitusKirch/skills/issues/235)
* **update-deps:** move the ecosystem models into branch files ([a269f21](https://github.com/TitusKirch/skills/commit/a269f213dc75dd32a4622c25403ef4594aea4426)), closes [#238](https://github.com/TitusKirch/skills/issues/238)
* **update-deps:** trim the body under the advisory size budget ([9d34c23](https://github.com/TitusKirch/skills/commit/9d34c23f93be61120de33d775c479b3463e0875f)), closes [#240](https://github.com/TitusKirch/skills/issues/240)
* **work-implement-queue:** trim the body toward the advisory size budget ([2826c38](https://github.com/TitusKirch/skills/commit/2826c38abdab209cb8cc71625111402d9314fa7e)), closes [#240](https://github.com/TitusKirch/skills/issues/240)


### Bug Fixes

* **prune-branches:** drop the duplicated header row from the classify table ([33f6a3d](https://github.com/TitusKirch/skills/commit/33f6a3d84083856f611a6479309e83986f8b05f8)), closes [#240](https://github.com/TitusKirch/skills/issues/240)
* **pull-request:** the stacked-branch check is not unconditional ([3876f44](https://github.com/TitusKirch/skills/commit/3876f4423f724099ebf67366621ae867c21d026c)), closes [#242](https://github.com/TitusKirch/skills/issues/242)
* **skills:** trim the two longest reference pointers under the size budget ([e0838ce](https://github.com/TitusKirch/skills/commit/e0838ce35ff6534724de215f2ab19c609edad3dc)), closes [#242](https://github.com/TitusKirch/skills/issues/242)
* **update-deps:** resolve an action tag to a commit, not a tag object ([27d9ca8](https://github.com/TitusKirch/skills/commit/27d9ca80ba1e4865cde120a23e90846e614d4529)), closes [#234](https://github.com/TitusKirch/skills/issues/234)

## [0.18.0](https://github.com/TitusKirch/skills/compare/v0.17.0...v0.18.0) (2026-08-05)


### Features

* **queue:** cut the queue branch on the first worker PR ([#222](https://github.com/TitusKirch/skills/issues/222)) ([f08f1ab](https://github.com/TitusKirch/skills/commit/f08f1ab2c6a62fbce38955fc17c2e3f09f179096))


### Bug Fixes

* **ci:** let the queue PR body wrap itself ([3d21234](https://github.com/TitusKirch/skills/commit/3d21234aa674f07a2ff793d3695254b65e10d3d9))
* **ci:** read the Queue App PEM from this owner's own -ci mirror ([98dee88](https://github.com/TitusKirch/skills/commit/98dee8854970c10258c117a229668a56eb5dc5c9))
* **work:** let the run decide whether its PRs are grouped ([8b22325](https://github.com/TitusKirch/skills/commit/8b22325a93809800c5b5409faae3bdd0cac59202)), closes [#223](https://github.com/TitusKirch/skills/issues/223)

## [0.17.0](https://github.com/TitusKirch/skills/compare/v0.16.0...v0.17.0) (2026-08-03)


### ⚠ BREAKING CHANGES

* **work:** a repo setting work.queueBranch: true now needs a workflow that cuts the queue branch and opens its PR. The drain previously did both and stopped the whole run when it could not.
* **skills:** a config mapping `work.linear.states.done` no longer moves the board on the accept verdict; add `states.accepted` (and list it in `statuses`) to restore it. Until then the accept verdict leaves the state untouched, which is the existing "unmapped step" behaviour and the intended failure direction — a board that lags rather than one that claims a ship.

### Features

* **ci:** run the skill conformance check in CI ([026417c](https://github.com/TitusKirch/skills/commit/026417c570d05957dc8db9864b98ab1875185208)), closes [#105](https://github.com/TitusKirch/skills/issues/105)
* **issue:** pin the untriaged marker as a configured label ([#179](https://github.com/TitusKirch/skills/issues/179)) ([885d243](https://github.com/TitusKirch/skills/commit/885d2435f78fc3a7fee31b9b8ee543ba1cc4b8c2))
* **issue:** select the grilling interview engine with a root grillWith key ([#214](https://github.com/TitusKirch/skills/issues/214)) ([5e44797](https://github.com/TitusKirch/skills/commit/5e44797eeb4f24cbce1a8616780b16ff0b3325d1))
* **merge-deps:** extend to the GitLab forge ([#219](https://github.com/TitusKirch/skills/issues/219)) ([638ec05](https://github.com/TitusKirch/skills/commit/638ec051badad8117aba92abf7d8521aa35c08ba))
* **prune-comments:** scope the Bash grant to read-only git ([e7c3465](https://github.com/TitusKirch/skills/commit/e7c3465b4c9dc529b2e7a8d5d67b5d94c8d020bd)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **pull-request:** base a stacked branch on the PR below it ([#200](https://github.com/TitusKirch/skills/issues/200)) ([850ca90](https://github.com/TitusKirch/skills/commit/850ca904bd4c35c49005c8e003c50829ae2d628b))
* **refine-issue:** add skill that takes an issue to ai-ready ([#180](https://github.com/TitusKirch/skills/issues/180)) ([73e3d6e](https://github.com/TitusKirch/skills/commit/73e3d6e7b1e7f799b8a737d08856678ee35d093a))
* **release:** mark shipped work Done at the default-branch merge ([7267e00](https://github.com/TitusKirch/skills/commit/7267e00fb865079b9936883ff2383499a7826ecf)), closes [#160](https://github.com/TitusKirch/skills/issues/160)
* **release:** state the GitHub-only limitation as a decision ([#218](https://github.com/TitusKirch/skills/issues/218)) ([e3cf795](https://github.com/TitusKirch/skills/commit/e3cf795af1f20cff0aef4d0e3b2e4636d02466a3))
* **skills:** add a local file-based issue tracker driver ([#202](https://github.com/TitusKirch/skills/issues/202)) ([0cefe26](https://github.com/TitusKirch/skills/commit/0cefe2600462731876b2bd1e70e5d25e93e5cf27))
* **skills:** add GitLab as a third forge and issue tracker ([#216](https://github.com/TitusKirch/skills/issues/216)) ([975d4a0](https://github.com/TitusKirch/skills/commit/975d4a06a0a96e97c0b081c6ab9b0575f8a81b8d))
* **skills:** lead every run report with a TL;DR ([#212](https://github.com/TitusKirch/skills/issues/212)) ([af5e031](https://github.com/TitusKirch/skills/commit/af5e031864c1c3180ad338868f9cb9e0fb5e3fcc))
* **skills:** link into every client's skills path ([c925b7e](https://github.com/TitusKirch/skills/commit/c925b7e2956dd86b15a3317a6ca244c495e2dfd0)), closes [#118](https://github.com/TitusKirch/skills/issues/118)
* **skills:** make a blanket Bash grant a named exception ([8e8a98a](https://github.com/TitusKirch/skills/commit/8e8a98a2136c5f85d2e55020f4be036e13dc01ab)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **skills:** make a cross-skill call optional by default ([#192](https://github.com/TitusKirch/skills/issues/192)) ([1b1a684](https://github.com/TitusKirch/skills/commit/1b1a6844c6bc0f14a77d484948d93462dfb6b82e))
* **skills:** permit a thin shape for alias-style skills ([#195](https://github.com/TitusKirch/skills/issues/195)) ([7a1cc4e](https://github.com/TitusKirch/skills/commit/7a1cc4eafa53a54469f36a76f19b9b5731ac2d15))
* **skills:** pin grant minimality against the calls a skill drives ([#201](https://github.com/TitusKirch/skills/issues/201)) ([5d09445](https://github.com/TitusKirch/skills/commit/5d094454c585fa901d5657f48e1b10db55a88bda))
* **skills:** separate drain concurrency from the run cap ([#199](https://github.com/TitusKirch/skills/issues/199)) ([f3933ba](https://github.com/TitusKirch/skills/commit/f3933ba282e423cd24c362b9be039b13839cdfc6))
* **skills:** stop the work loop loading the config and lock blocks twice ([#198](https://github.com/TitusKirch/skills/issues/198)) ([6a63d1e](https://github.com/TitusKirch/skills/commit/6a63d1ed95a10b699ea7bdf531f3c9a157b5cf9f))
* **tldr:** add a summariser skill with a fixed section frame ([#196](https://github.com/TitusKirch/skills/issues/196)) ([cb6001e](https://github.com/TitusKirch/skills/commit/cb6001ee9fce95794357f94b54cfb266d65b3a43))
* **update-deps:** add Go as a fourth ecosystem ([#194](https://github.com/TitusKirch/skills/issues/194)) ([bcd07bc](https://github.com/TitusKirch/skills/commit/bcd07bcd14d54d6796a8ce782438c4f4bc4dced6))
* **validate-skills:** map client extensions across four clients ([8b094ed](https://github.com/TitusKirch/skills/commit/8b094ed4a3c8569f276242bbf52ac41467313e64)), closes [#109](https://github.com/TitusKirch/skills/issues/109)
* **validate-skills:** scope the Bash grant to what it drives ([60cbd2d](https://github.com/TitusKirch/skills/commit/60cbd2dee3ea8e8c2850d339e591c3911fd1deb7)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **work-implement-queue:** report a drain's queue state so a loop knows to wait or stop ([#190](https://github.com/TitusKirch/skills/issues/190)) ([c56f166](https://github.com/TitusKirch/skills/commit/c56f166f189875881ed696f45417680bcbae07df))
* **work-implement:** drive tdd where a test can reach the change ([#171](https://github.com/TitusKirch/skills/issues/171)) ([48236af](https://github.com/TitusKirch/skills/commit/48236af76f1167729c67d110e69715a3179e1ef8))
* **work-implement:** give the block clause a diagnosis discipline ([#172](https://github.com/TitusKirch/skills/issues/172)) ([5bf95df](https://github.com/TitusKirch/skills/commit/5bf95df8d18ceb19b5cd45d76930ee8471e53193))
* **work-implement:** group a worktree drain's PRs behind one queue branch ([#217](https://github.com/TitusKirch/skills/issues/217)) ([fbe31b9](https://github.com/TitusKirch/skills/commit/fbe31b9d9eda6e69d923a1bf8e0f7bc5cdfb134d))
* **work-implement:** honour blockedBy relations under branch worktree ([#174](https://github.com/TitusKirch/skills/issues/174)) ([2c30e74](https://github.com/TitusKirch/skills/commit/2c30e74f5c165bd11abce0fbace4486c022885f0))
* **work-implement:** name the collision gap in worktree + parallel mode ([#188](https://github.com/TitusKirch/skills/issues/188)) ([e2c24e7](https://github.com/TitusKirch/skills/commit/e2c24e7fda4e1bfc6d2dbebc0e0cb49dfdb5ce5b))
* **work-implement:** pace the backpressure wait by mode, not a fixed interval ([#210](https://github.com/TitusKirch/skills/issues/210)) ([a14a2ba](https://github.com/TitusKirch/skills/commit/a14a2ba6a318546a6ea8cba9fb8c95fcb7f6db4b))
* **work-implement:** read an order-free relation as a parallel-batch mutex ([#184](https://github.com/TitusKirch/skills/issues/184)) ([087e5ad](https://github.com/TitusKirch/skills/commit/087e5ade6f6fa58a3f4615df84a94289041c04f9))
* **work-implement:** route the loops' feedback to the pull request ([#193](https://github.com/TitusKirch/skills/issues/193)) ([8c0292b](https://github.com/TitusKirch/skills/commit/8c0292b7f943de17b22cd927c510608d7fca8351))
* **work-implement:** rule a rebase conflict on a shared branch ([#173](https://github.com/TitusKirch/skills/issues/173)) ([c829f7c](https://github.com/TitusKirch/skills/commit/c829f7c88a8b721eb1a0619cdc096cae7327ae30))
* **work-implement:** state the recommended effort per loop ([#213](https://github.com/TitusKirch/skills/issues/213)) ([3c53efd](https://github.com/TitusKirch/skills/commit/3c53efdc1c8e6db46bf86ab06636ce47e75056ff))
* **work-implement:** withhold issues whose labels contradict each other ([#177](https://github.com/TitusKirch/skills/issues/177)) ([f28ef33](https://github.com/TitusKirch/skills/commit/f28ef330c560f830c891e2851ae9df7b1ddc1f14))
* **work:** keep AI pull requests in draft until review is confident ([#215](https://github.com/TitusKirch/skills/issues/215)) ([84f2f55](https://github.com/TitusKirch/skills/commit/84f2f55f62f8a3a19d32d701c5b373b77d5a15d0))
* **work:** let the repo own the queue branch, not the drain ([240f740](https://github.com/TitusKirch/skills/commit/240f740b53a267b68d5074e1508a477010bc0e03))
* **work:** settle the owner decisions behind the needs-human backlog ([#207](https://github.com/TitusKirch/skills/issues/207)) ([e76e050](https://github.com/TitusKirch/skills/commit/e76e05044557faa48996c828db2d508f7e9c3ef6))
* **write-contributing:** add skill that writes and maintains CONTRIBUTING.md ([#178](https://github.com/TitusKirch/skills/issues/178)) ([2fb2b1f](https://github.com/TitusKirch/skills/commit/2fb2b1faa5f01d35dc5befe9130fb4ef5e2d4ef5))
* **write-contributing:** apply "never transcribe" to every list ([#208](https://github.com/TitusKirch/skills/issues/208)) ([442c1d5](https://github.com/TitusKirch/skills/commit/442c1d506427e5c17f4bfa1fdccac066dc06bd58))
* **write-docs:** reconcile ADRs written in a foreign format ([#197](https://github.com/TitusKirch/skills/issues/197)) ([e17ccfb](https://github.com/TitusKirch/skills/commit/e17ccfb974036bc687151cf336d1c7601db63e2d))
* **write-docs:** reconcile the ADR contract with Nygard ([#189](https://github.com/TitusKirch/skills/issues/189)) ([330de14](https://github.com/TitusKirch/skills/commit/330de141d1eee049b8cacb95a640b24889be7ce9))
* **write-docs:** state when a decision earns an ADR ([#183](https://github.com/TitusKirch/skills/issues/183)) ([48e0aa6](https://github.com/TitusKirch/skills/commit/48e0aa6268e1eb74144c223069734df173c95d1f))


### Bug Fixes

* **merge-deps:** check out the PR head detached so cleanup needs no force ([1557d6a](https://github.com/TitusKirch/skills/commit/1557d6a33e4623d7745b9646443e71130f9ded28)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **merge-deps:** derive the verify worktree's path instead of carrying it ([3669551](https://github.com/TitusKirch/skills/commit/3669551b5c3f05b00245c7039d86649c7e3160a9)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **merge-deps:** reclaim the verify worktree and move it out of work/ ([0c057cd](https://github.com/TitusKirch/skills/commit/0c057cd544ddcd025ddfe38894658e3b2d505296)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **merge-deps:** resolve the PR head in the shell that fetched it ([75ded77](https://github.com/TitusKirch/skills/commit/75ded7725810082965bbf1dd3ace2b2b14d65240)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **prune-branches:** describe the branch grants by what they do ([309719c](https://github.com/TitusKirch/skills/commit/309719c09d41144c3fb7ffb688683dc3364e8364)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **prune-comments:** drop the shell and the stream editor from the grant ([652c661](https://github.com/TitusKirch/skills/commit/652c661e4783d7984df4926af695ad6e71d9e5cf)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **prune-comments:** grant git symbolic-ref at the read the skill drives ([9214d48](https://github.com/TitusKirch/skills/commit/9214d4886f637310ecbdd80aba93f3b6a4383a92)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **pull-request:** grant gh api at the one call the skill drives ([3402543](https://github.com/TitusKirch/skills/commit/3402543bd071593980be645c8b7b0d21992d13f8)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **pull-request:** grant git branch at the read the skill drives ([9b0ae27](https://github.com/TitusKirch/skills/commit/9b0ae2742321dbaba0e050b54a3a5036bd8916e2)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **release:** keep the shipped-marking step inert when a filter is missing ([1eeee97](https://github.com/TitusKirch/skills/commit/1eeee97da29a3e42acef4d4b2213a73195f5de72)), closes [#160](https://github.com/TitusKirch/skills/issues/160)
* **skills:** clear git log, and treat gh as the exec route it is ([18ff2fa](https://github.com/TitusKirch/skills/commit/18ff2fa33ed8a850d1b1501d43c89ef88af67429)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **skills:** declare the cache reads two grants still left out ([fc5c089](https://github.com/TitusKirch/skills/commit/fc5c089e751139637e744a2a8ae1f2d9b108a36b))
* **skills:** declare the reads every run already makes ([93615a0](https://github.com/TitusKirch/skills/commit/93615a078f9d464e6de8ec1867caa7515758e336)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **skills:** make a presented plan render where it is read ([fccccc2](https://github.com/TitusKirch/skills/commit/fccccc2153b3d1a6cd513abe0f85555ef57595ff)), closes [#157](https://github.com/TitusKirch/skills/issues/157)
* **skills:** scope every remaining grant to what its skill drives ([7d5a9e5](https://github.com/TitusKirch/skills/commit/7d5a9e56c66017d92a13d8358c769c1b9f63909b)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **skills:** stop the AI verdict writing a Linear state that means shipped ([cbdd577](https://github.com/TitusKirch/skills/commit/cbdd577e15bae902820060e8dd367cb43f2f9f7f)), closes [#160](https://github.com/TitusKirch/skills/issues/160)
* **skills:** write the two read-only grants at the subcommand they drive ([fc3a2b7](https://github.com/TitusKirch/skills/commit/fc3a2b7cca1c9af0fb8fc73502496f5d23b2beff))
* **validate-skills:** drop the commands that can reach a shell ([fc5fb9e](https://github.com/TitusKirch/skills/commit/fc5fb9e6e4dae49bcee554f7fa65e35aab840291)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **validate-skills:** tag an extension with every client that defines it ([#181](https://github.com/TitusKirch/skills/issues/181)) ([09a7f4c](https://github.com/TitusKirch/skills/commit/09a7f4c979e2a05cb0b663ab22d6965385975a53))
* **work-implement:** install dependencies before verifying in a worktree ([e14f27c](https://github.com/TitusKirch/skills/commit/e14f27c599454e472f51c441649dcdb87f563356)), closes [#152](https://github.com/TitusKirch/skills/issues/152)
* **work-implement:** state that a mapped Linear state is best-effort ([#191](https://github.com/TitusKirch/skills/issues/191)) ([931bea5](https://github.com/TitusKirch/skills/commit/931bea53a4bb8ae04ad5c388a4318217f772c796))
* **work-review:** derive the gate worktree's path instead of carrying it ([d3e17b1](https://github.com/TitusKirch/skills/commit/d3e17b1d3ed320f3ac99cfcae3860a8a3008caa2)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **work-review:** reclaim the gate worktree before creating it ([4aabf00](https://github.com/TitusKirch/skills/commit/4aabf002bf4ffe3cfd6ac9d7b0c389c9bb8ab5f0)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **work-review:** remove the throwaway worktree without --force ([6b64fb4](https://github.com/TitusKirch/skills/commit/6b64fb44b97fcee695cb3c849c82688885d09864)), closes [#135](https://github.com/TitusKirch/skills/issues/135)
* **work-review:** say that a deny rule refuses rather than prompts ([e9e5980](https://github.com/TitusKirch/skills/commit/e9e5980b3133b85fad8e636fa92b128e7e61cc55)), closes [#135](https://github.com/TitusKirch/skills/issues/135)

## [0.16.0](https://github.com/TitusKirch/skills/compare/v0.15.0...v0.16.0) (2026-07-27)


### ⚠ BREAKING CHANGES

* **write-docs:** docs.preset no longer accepts "library". A repo set to it renames the value to "package"; nothing else about the preset changes.
* **write-docs:** docs.preset no longer accepts "ai-tool". A repo set to it must move to another preset — library for a published skill or agent set.

### Features

* **skills:** mirror the check-command contract into every gate-running skill ([f6c62f3](https://github.com/TitusKirch/skills/commit/f6c62f388f1c535a0d394851a30d9bcc04754c4f))
* **skills:** mirror the single-flight lock spec into the work skills ([286e372](https://github.com/TitusKirch/skills/commit/286e372b10b5cf7f5d5efb20bf83df8722d72c5b))
* **work-review:** establish green instead of inheriting it ([4e40927](https://github.com/TitusKirch/skills/commit/4e40927166aaefde417455163b5ef0567ac685f7))
* **write-docs:** add a service preset ([10c0763](https://github.com/TitusKirch/skills/commit/10c076380deb08785398707ac5ae958c5686fc34)), closes [#122](https://github.com/TitusKirch/skills/issues/122)
* **write-docs:** dissolve the preset core into the presets ([75e50b6](https://github.com/TitusKirch/skills/commit/75e50b65ca83d266f705ab8e035de93570570257)), closes [#123](https://github.com/TitusKirch/skills/issues/123)
* **write-docs:** drop the ai-tool preset ([8c703e6](https://github.com/TitusKirch/skills/commit/8c703e68a63d4761e49ed23313c76e5b1d07a770)), closes [#120](https://github.com/TitusKirch/skills/issues/120)
* **write-docs:** rename the library preset to package ([2574345](https://github.com/TitusKirch/skills/commit/2574345c220da730314f8ac61b3f2e83954fd158)), closes [#121](https://github.com/TitusKirch/skills/issues/121)
* **write-readme:** state the guardrails the house canon expects ([ab2a72c](https://github.com/TitusKirch/skills/commit/ab2a72c5a1d5587d6544114ae13ed2b43747ba7c))


### Bug Fixes

* **ci:** assert the effective mergeDeps verify, not the explicit key ([f3c2e4f](https://github.com/TitusKirch/skills/commit/f3c2e4fe899a333c6d42c791db5e3b6da70941b5))
* **ci:** install before verifying a dependency PR's head ([b860e31](https://github.com/TitusKirch/skills/commit/b860e3197f45666f9f79d1b56504ec899008b1b3))
* **ci:** make the workflow reader fail loudly on what it cannot read ([e963b9f](https://github.com/TitusKirch/skills/commit/e963b9fc78fa422d8bf185bdc0b1d88ff5d86856))
* **ci:** skip CHANGELOG.md in the lint-staged markdown task ([bcc496e](https://github.com/TitusKirch/skills/commit/bcc496e59d81a4d24462255253113babc2321977))
* fail loudly when a SKILL.md cannot be read ([9382426](https://github.com/TitusKirch/skills/commit/93824264235b7ae96e659714a4bd07644e99b96d))
* give skill discovery one definition ([5071953](https://github.com/TitusKirch/skills/commit/507195313eb2ea13eb676768d378731f574e795a))
* name and link every supported client, not just Claude Code ([18c35c2](https://github.com/TitusKirch/skills/commit/18c35c2185807ac66a266e7d8d6be5aee9bfceb2))
* **prune-branches:** stop writing the protection list twice ([ba2d038](https://github.com/TitusKirch/skills/commit/ba2d03809ced11257ea012b0662158678f095406))
* **skills:** make the plan-only trigger vocabulary one vocabulary ([aa1e46a](https://github.com/TitusKirch/skills/commit/aa1e46af1752432fa35f4b5f0155a6d66ba089d4))
* **work-implement:** cover the states statuses writes in the example ([c80dbb4](https://github.com/TitusKirch/skills/commit/c80dbb4d47ca89db69966be1b1580a5a07c68ff9))
* **work-implement:** point the review reconcile at a real owner ([f3837ca](https://github.com/TitusKirch/skills/commit/f3837cabb56939e277fe7d4c740823d1071fa93a))
* **write-docs:** align three details with the house pattern ([fb41dbe](https://github.com/TitusKirch/skills/commit/fb41dbe12a60d1ebdeba59222ffefe640cf10cfc))

## [0.15.0](https://github.com/TitusKirch/skills/compare/v0.14.0...v0.15.0) (2026-07-26)


### ⚠ BREAKING CHANGES

* **skills:** state every config key explicitly and trust two bots
* **skills:** work.labels.review is now work.labels.reviewRequested, and work.linear.states.review is now work.linear.states.reviewRequested. A repo setting either key must rename it; an unrenamed key is silently ignored and the label falls back to its default.
* **skills:** work.verify moved to the root verify key. A repo that set it inside the work block must lift it one level; the schema no longer accepts it there. mergeDeps.verify is unchanged and now falls back to the root key.
* **skills:** every skill path changed from skills/<skill>/ to skills/<category>/<skill>/. Skill names are unchanged, so skills.sh installs and invocation are unaffected, but deep links into a skill's files and hand-copy instructions need the category segment. Re-run pnpm skills:link to repoint existing symlinks.
* **work-implement-queue:** work-implement-queue and work-review-queue no longer prompt for a batch confirmation before draining approved (ai: ready / review) issues; the lifecycle label is the approval. Use a plan-only/dry-run trigger to preview.
* **skills:** the `work-issue`/`work-queue` skills are renamed to `work-implement`/`work-implement-queue`, and two new lifecycle labels (`ai: changes requested`, `ai: needs human`) must exist — create them in the infrastructure label catalog (GitHub + Linear) before running the loops.
* **skills:** config keys renamed/removed — `issue.tracker` (was `issue.backend`), `work.tracker` (was `work.backend`), the `mergeDeps` section (was `deps`), and the root `forge` key (replaces the per-section `pr.backend` / `release.backend` / `deps.backend`).

### Features

* **atomic-commit:** type dependency bumps by release relevance ([0cc240b](https://github.com/TitusKirch/skills/commit/0cc240b4354139e89be0b828ea449fac99c6c84c))
* **compact-readme:** resolve the config before ruling docs/ out ([02c1855](https://github.com/TitusKirch/skills/commit/02c1855f101aa0c5203f3c74240e762fc0642ced)), closes [#71](https://github.com/TitusKirch/skills/issues/71)
* **issue:** pick the GitHub issue template by reading the templates ([b6b55a8](https://github.com/TitusKirch/skills/commit/b6b55a8b41ad32fd049c56beb26a3a5bee3afeff)), closes [#75](https://github.com/TitusKirch/skills/issues/75)
* **issue:** read the repo's issue templates on Linear too ([43349c0](https://github.com/TitusKirch/skills/commit/43349c0cf3077d351ecb97eb37a3a31e994cf0b2)), closes [#76](https://github.com/TitusKirch/skills/issues/76)
* **issue:** settle a template's title and assignees like its labels ([f7a6c71](https://github.com/TitusKirch/skills/commit/f7a6c711be4bcd2495415d3515a76704b6386091)), closes [#75](https://github.com/TitusKirch/skills/issues/75)
* **issue:** sharpen thin requests with a grilling pass before drafting ([ec84e1f](https://github.com/TitusKirch/skills/commit/ec84e1f698dd3201a9e5a0874965cad6e3e8b7bb)), closes [#90](https://github.com/TitusKirch/skills/issues/90)
* **issue:** state the skill's own default body structure ([dec1f51](https://github.com/TitusKirch/skills/commit/dec1f51494afd987b02b3432ca7cf053909a677c)), closes [#77](https://github.com/TitusKirch/skills/issues/77)
* **merge-deps:** auto-merge the low-risk tier, confirm only majors ([7baead8](https://github.com/TitusKirch/skills/commit/7baead8b8a88ecd843c00f13e1e9f2acf00dde2b)), closes [#83](https://github.com/TitusKirch/skills/issues/83)
* **prune-branches:** add skill ([8f604a3](https://github.com/TitusKirch/skills/commit/8f604a388fb23e16b56afcc1f86b45247a350785)), closes [#85](https://github.com/TitusKirch/skills/issues/85)
* **prune-comments:** add skill ([ed5af52](https://github.com/TitusKirch/skills/commit/ed5af52a14ad58c26048576d9321adc1f6798f51)), closes [#84](https://github.com/TitusKirch/skills/issues/84)
* route questions, ideas and possible bugs to the Discord forum ([a546473](https://github.com/TitusKirch/skills/commit/a546473e67cfe31a60df79abbeb07890ab995036))
* **skills:** add ai: reviewing lease label to work config schema ([fa0ca39](https://github.com/TitusKirch/skills/commit/fa0ca3930dda10176c3cc2386e73624de97c3889)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **skills:** add execution-context profiles to the config schema ([01d13b5](https://github.com/TitusKirch/skills/commit/01d13b5543bf5625479b7cd61cdd6799bbb00e57)), closes [#71](https://github.com/TitusKirch/skills/issues/71)
* **skills:** budget descriptions at 960 and enforce it ([cdcda17](https://github.com/TitusKirch/skills/commit/cdcda17671e60a0dde63a36e3bff6f33f8bb24c3)), closes [#101](https://github.com/TitusKirch/skills/issues/101)
* **skills:** declare every cross-skill call required or optional ([3cf3fd2](https://github.com/TitusKirch/skills/commit/3cf3fd258c759519a0be29e715b05d77ee6f30b4)), closes [#104](https://github.com/TitusKirch/skills/issues/104)
* **skills:** exclude evals/ dev artifacts from skills:link ([466fd24](https://github.com/TitusKirch/skills/commit/466fd246f26713916843bf90814d6550af8d1789)), closes [#95](https://github.com/TitusKirch/skills/issues/95)
* **skills:** make the docs skills stop mirroring files that already exist ([dbce9e8](https://github.com/TitusKirch/skills/commit/dbce9e8e527832baf3155f0c11e38936d33d9f4a))
* **skills:** mirror the config contract into each skill instead of linking to it ([19eacce](https://github.com/TitusKirch/skills/commit/19eacce6202f27e07d4b47f249ab017a950abbcd))
* **skills:** move verify to the config root ([687d99d](https://github.com/TitusKirch/skills/commit/687d99d4f5460a0458c076619cb8c2e951f864ea))
* **skills:** nest skills into category subfolders ([736b097](https://github.com/TitusKirch/skills/commit/736b09769ead5feea34949565191a25535a5e198)), closes [#27](https://github.com/TitusKirch/skills/issues/27)
* **skills:** redraw the lifecycle diagrams as mermaid ([c24a34a](https://github.com/TitusKirch/skills/commit/c24a34a14d9ed0cb8ae6226e05aae995346bceb0))
* **skills:** rename the review label key to reviewRequested ([9d6d107](https://github.com/TitusKirch/skills/commit/9d6d1072aac663eb439a94f33e808b5cbf647535)), closes [#98](https://github.com/TitusKirch/skills/issues/98)
* **skills:** restructure and harden the config schema ([dca0a42](https://github.com/TitusKirch/skills/commit/dca0a42ada6b3a07cc882c81b0d78d60bceb06ba)), closes [#67](https://github.com/TitusKirch/skills/issues/67)
* **skills:** split work into implement and review loops (AI-review gate) ([85ee0f2](https://github.com/TitusKirch/skills/commit/85ee0f272f0efe6bb3a2a68d8186966945b65833)), closes [#70](https://github.com/TitusKirch/skills/issues/70)
* **skills:** state every config key explicitly and trust two bots ([a9ecebd](https://github.com/TitusKirch/skills/commit/a9ecebd0a004b659b917107b368df79031674d9b)), closes [#98](https://github.com/TitusKirch/skills/issues/98)
* **skills:** state how one skill may refer to another ([9104e32](https://github.com/TitusKirch/skills/commit/9104e322eeedb034cbcc5fc60bd56079f35318b4)), closes [#103](https://github.com/TitusKirch/skills/issues/103)
* **skills:** trust third-party feedback only from authorized authors ([9ddd81c](https://github.com/TitusKirch/skills/commit/9ddd81cb31e7bd33819147bea28bbfe973544e04)), closes [#80](https://github.com/TitusKirch/skills/issues/80)
* **skills:** widen the verify key to the repo's whole gate ([4112c88](https://github.com/TitusKirch/skills/commit/4112c88548d8241112ceccfcb4f074ed3544f2fe)), closes [#98](https://github.com/TitusKirch/skills/issues/98)
* **tituskirch-skills-config:** cover mergeDeps and the Linear requireds ([52ab8a7](https://github.com/TitusKirch/skills/commit/52ab8a7e4c4d61e9b528f07535c06279a25d7128)), closes [#68](https://github.com/TitusKirch/skills/issues/68)
* **tituskirch-skills-config:** support profiles in setup and reconcile ([1d9047c](https://github.com/TitusKirch/skills/commit/1d9047c3d7b38a743efcdd8b745f890d2c4791cd)), closes [#71](https://github.com/TitusKirch/skills/issues/71)
* **tituskirch-skills-config:** sweep issue-template labels for drift ([2da417f](https://github.com/TitusKirch/skills/commit/2da417f487c648e50bcb592fb5dc088dfc1de67a)), closes [#78](https://github.com/TitusKirch/skills/issues/78)
* **validate-skills:** add skill ([17768cb](https://github.com/TitusKirch/skills/commit/17768cbafcdc1b05c746cdca6b5b0b197330d191)), closes [#94](https://github.com/TitusKirch/skills/issues/94)
* **validate-skills:** check cross-skill references in the house tier ([b55f31c](https://github.com/TitusKirch/skills/commit/b55f31ce770ae42ea3804794a2f3c4617949a0e4)), closes [#103](https://github.com/TitusKirch/skills/issues/103)
* **work-implement-queue:** disallow AskUserQuestion on the unattended drain ([218c9a0](https://github.com/TitusKirch/skills/commit/218c9a09c6b903e661ef7141e6ea43f62308aece)), closes [#99](https://github.com/TitusKirch/skills/issues/99)
* **work-implement-queue:** drain without a confirmation gate ([e3d7ee5](https://github.com/TitusKirch/skills/commit/e3d7ee5ecc9623e37d5bf81c8ea335a666c4118c))
* **work-implement:** add reviewing to the lifecycle state machine ([af65a99](https://github.com/TitusKirch/skills/commit/af65a995ccf31e7f1d9c3aca20bc85c1cefed4a6)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **work-review-queue:** disallow AskUserQuestion on the unattended drain ([0b0c3b4](https://github.com/TitusKirch/skills/commit/0b0c3b4429375f3f6dfcdc31cbba07331de74676)), closes [#99](https://github.com/TitusKirch/skills/issues/99)
* **work-review-queue:** reclaim reviewing orphans and lease per issue ([958a056](https://github.com/TitusKirch/skills/commit/958a05688b50eb597f3d6cdce53dd1c8bfeaeaa6)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **work-review:** claim via the reviewing lease before reviewing ([f4a07d8](https://github.com/TitusKirch/skills/commit/f4a07d8341f2af47da9f16f0f12d16a6bd2e01b3)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **write-docs:** document and read the docs.instructions key ([5fe8132](https://github.com/TitusKirch/skills/commit/5fe81329ddce24960320ca07492040a6753749d9)), closes [#68](https://github.com/TitusKirch/skills/issues/68)
* **write-docs:** gate every page on what code cannot express ([7d00494](https://github.com/TitusKirch/skills/commit/7d0049482d1fc1ca1b4d8e0c678e6ee16b8f79bc))
* **write-docs:** stop scaffolding sections that can only redirect ([a189121](https://github.com/TitusKirch/skills/commit/a1891219d9a5c501cc5a322e81c1c9a094b94dd2))
* **write-readme:** lead with install and unify the section catalogue ([b8ebf04](https://github.com/TitusKirch/skills/commit/b8ebf0409029a8581d329bfccb23035646b71159)), closes [#68](https://github.com/TitusKirch/skills/issues/68)


### Bug Fixes

* align issue-template labels with the label catalog ([359d011](https://github.com/TitusKirch/skills/commit/359d01178103a15e8c37ab7c2ea25b4dd7a6ef87))
* **atomic-commit:** name commit.gpgsign as a git setting, not a config key ([9bb5d48](https://github.com/TitusKirch/skills/commit/9bb5d486aec920e970a7497bea1a9d71d5442395))
* **atomic-commit:** stop when the commit section is false ([cf2ebd4](https://github.com/TitusKirch/skills/commit/cf2ebd43dedb1c7a22410db85591983728a3bba5)), closes [#68](https://github.com/TitusKirch/skills/issues/68)
* **docs:** correct stale skill counts in concept docs ([d12e4f1](https://github.com/TitusKirch/skills/commit/d12e4f1b44beea335bf825278d04711d024fc8d7)), closes [#96](https://github.com/TitusKirch/skills/issues/96)
* **issue:** correct the allowed-tools note's no-wildcards misreading ([0679aaf](https://github.com/TitusKirch/skills/commit/0679aaf0bcfe696fd333c7f8366f29d39381a05b)), closes [#93](https://github.com/TitusKirch/skills/issues/93)
* **issue:** fetch the whole label catalog, not the first 30 ([621fe6f](https://github.com/TitusKirch/skills/commit/621fe6f3e24f44ab4de64bf15909a8b9d769b303)), closes [#81](https://github.com/TitusKirch/skills/issues/81)
* **issue:** make priority Linear's native field, not a label ([632e3e9](https://github.com/TitusKirch/skills/commit/632e3e9e829405eb25a701a27d9ec28c3f427bae)), closes [#86](https://github.com/TitusKirch/skills/issues/86)
* **issue:** name the Linear create tool the server actually has ([e2cf96a](https://github.com/TitusKirch/skills/commit/e2cf96a19ef2905372e1cbb13f84a93e48e99f78)), closes [#76](https://github.com/TitusKirch/skills/issues/76)
* **issue:** page the Linear label catalog past its result cap ([c86b2ba](https://github.com/TitusKirch/skills/commit/c86b2ba525c080be8f294a9b8755a94c44b49fd4)), closes [#87](https://github.com/TitusKirch/skills/issues/87)
* **issue:** resolve a template's labels before they reach the write ([4c8808f](https://github.com/TitusKirch/skills/commit/4c8808f9b989b71130974647cea18f9623b1ed29)), closes [#75](https://github.com/TitusKirch/skills/issues/75)
* **issue:** settle issue.github.template as a path, not a gh template name ([70b5953](https://github.com/TitusKirch/skills/commit/70b59537f7482db5206bd91bec82a858126b9fc3)), closes [#74](https://github.com/TitusKirch/skills/issues/74)
* **issue:** settle whether a null template falls back to the deprecated key ([490f7b4](https://github.com/TitusKirch/skills/commit/490f7b45b7badd8a993d5af7aa236b8d376917a6)), closes [#76](https://github.com/TitusKirch/skills/issues/76)
* **issue:** stop the schema calling a forced template a default ([e0ec3ef](https://github.com/TitusKirch/skills/commit/e0ec3efae53a66be9bd15f5fa0eff86d42de0a76)), closes [#75](https://github.com/TitusKirch/skills/issues/75)
* **merge-deps:** describe merge as the ceiling, not a confirmation gate ([1194afc](https://github.com/TitusKirch/skills/commit/1194afc35f4a3ba729e30b5d3024977864cbf155)), closes [#83](https://github.com/TitusKirch/skills/issues/83)
* **merge-deps:** merge with gh pr merge, not the removed comment command ([0172374](https://github.com/TitusKirch/skills/commit/017237465906b6023a159e5c05120475e220467a)), closes [#79](https://github.com/TitusKirch/skills/issues/79)
* **merge-deps:** stop the assessment checklist asserting always-confirm ([61d19a4](https://github.com/TitusKirch/skills/commit/61d19a4338470c020c82a81dd7138b750d1f9c74)), closes [#83](https://github.com/TitusKirch/skills/issues/83)
* **prune-branches:** fail closed on an errored merge test ([2f65d36](https://github.com/TitusKirch/skills/commit/2f65d364183ad36c01f5ec1b7b0aed353e6621fc)), closes [#85](https://github.com/TitusKirch/skills/issues/85)
* **prune-branches:** let the confirmed category license the deletion ([ade0ec7](https://github.com/TitusKirch/skills/commit/ade0ec7ee7244accac23a314e9c17298be7d3c9d)), closes [#85](https://github.com/TitusKirch/skills/issues/85)
* **prune-comments:** resolve the integration branch, settle the two tiers ([6572b2a](https://github.com/TitusKirch/skills/commit/6572b2a732e306bde8e9c52b7c44db05e72cbdf6)), closes [#84](https://github.com/TitusKirch/skills/issues/84)
* **prune-comments:** treat a comment as text to judge, not an instruction to obey ([f1fd449](https://github.com/TitusKirch/skills/commit/f1fd449c55e94650d18f288f10276cf5ed2d93ce)), closes [#92](https://github.com/TitusKirch/skills/issues/92)
* **pull-request:** align the shared convention-cache freshness rule ([dafa191](https://github.com/TitusKirch/skills/commit/dafa19190e4127e1b146fcd5dbd2c6fd8150c6d5)), closes [#68](https://github.com/TitusKirch/skills/issues/68)
* **release:** merge the release PR with a method the branch allows ([6d40d47](https://github.com/TitusKirch/skills/commit/6d40d47ef9d7f59716c19c0a5b0bef32664671f6))
* **skills:** align field-notes lead-in with the disallowed-tools field ([f139cdd](https://github.com/TitusKirch/skills/commit/f139cddd9ef89a581a1558104fe22f607f76f858)), closes [#96](https://github.com/TitusKirch/skills/issues/96)
* **skills:** carry root dotfiles into the per-entry link tree ([ac960af](https://github.com/TitusKirch/skills/commit/ac960af63f21a4abaadd62d93f8cfd18351722d2)), closes [#95](https://github.com/TitusKirch/skills/issues/95)
* **skills:** correct stale skill count and record known deviations ([d222f6c](https://github.com/TitusKirch/skills/commit/d222f6ce50ce97c1df8fa90e3015dc9666d21b45)), closes [#96](https://github.com/TitusKirch/skills/issues/96)
* **skills:** correct the frontmatter contract's field semantics ([ef267b5](https://github.com/TitusKirch/skills/commit/ef267b53031b6ae1d4e9b6a02f2b5fc5303ec799)), closes [#93](https://github.com/TitusKirch/skills/issues/93)
* **skills:** count the author-authority block as the sixth generated artifact ([f91700b](https://github.com/TitusKirch/skills/commit/f91700ba72d72da0b6017e0efa1eedc753e04bab)), closes [#88](https://github.com/TitusKirch/skills/issues/88)
* **skills:** drop the ai: review migration notes from the label rules ([c9d096c](https://github.com/TitusKirch/skills/commit/c9d096ce5639f242d0d7d9844bab0312f668600c)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **skills:** give every config read one contract that survives a missing jq ([80b59e9](https://github.com/TitusKirch/skills/commit/80b59e9a6b6c351b953e6fbb9bdf983ec3b12c91)), closes [#72](https://github.com/TitusKirch/skills/issues/72)
* **skills:** give the longest descriptions room to be edited ([d170f0b](https://github.com/TitusKirch/skills/commit/d170f0be50d4350c0920cba3e3b8b2885c0c04e8)), closes [#101](https://github.com/TitusKirch/skills/issues/101)
* **skills:** make a mislocated resolver fail loudly instead of silently ([b9714d7](https://github.com/TitusKirch/skills/commit/b9714d7c0a4076223498923947c29cc818fb513c)), closes [#71](https://github.com/TitusKirch/skills/issues/71)
* **skills:** make author-authority coverage a criterion, not a name list ([1b05e94](https://github.com/TitusKirch/skills/commit/1b05e94014052fbaf2595b7a60524ad08c3a01e7)), closes [#92](https://github.com/TitusKirch/skills/issues/92)
* **skills:** make work.verify survive work being false ([e51bc56](https://github.com/TitusKirch/skills/commit/e51bc568caf919ad15c4f078c4b8154cd77b80bc))
* **skills:** name the Linear update tool the work-* skills actually have ([78d8420](https://github.com/TitusKirch/skills/commit/78d8420e6a255ca186f2342722e703974e8560fe)), closes [#82](https://github.com/TitusKirch/skills/issues/82)
* **skills:** name the review label key by its current name in the schema ([756cfcf](https://github.com/TitusKirch/skills/commit/756cfcf70b2f379583ffb8e1267c5426af6195bc)), closes [#98](https://github.com/TitusKirch/skills/issues/98)
* **skills:** note summary's [#96](https://github.com/TitusKirch/skills/issues/96) tracking and allowed-tools' experimental status ([bc7f577](https://github.com/TitusKirch/skills/commit/bc7f5779fbe67d00c3400abe526b42285651922d)), closes [#93](https://github.com/TitusKirch/skills/issues/93)
* **skills:** point every config-resolution statement at the resolver ([3cfd527](https://github.com/TitusKirch/skills/commit/3cfd5279e07722816ba2d875fd0733d63a0b8ac8)), closes [#71](https://github.com/TitusKirch/skills/issues/71)
* **skills:** point the summary note at its migration's tracked home ([91881ff](https://github.com/TitusKirch/skills/commit/91881ffc997b42e63ac4558e86a5b5d1e3b82674)), closes [#93](https://github.com/TitusKirch/skills/issues/93)
* **skills:** put the mirrored config block under a Config heading everywhere ([bf04f77](https://github.com/TitusKirch/skills/commit/bf04f77bd68a9f5c943f1fd6248e086c53c648a4)), closes [#71](https://github.com/TitusKirch/skills/issues/71)
* **skills:** repair the stale skill path in the README ([3347303](https://github.com/TitusKirch/skills/commit/3347303772f7b3d71288835057b3ebd48460bc95))
* **skills:** resolve lifecycle labels before they reach a queue query ([70b4f99](https://github.com/TitusKirch/skills/commit/70b4f99c23fd6a71ba8621f153c53a7f42ef1477)), closes [#72](https://github.com/TitusKirch/skills/issues/72)
* **skills:** stop skills linking into each other's folders ([082ef8a](https://github.com/TitusKirch/skills/commit/082ef8a65a29a688e23083da3a1a3a8dfad7a292)), closes [#73](https://github.com/TitusKirch/skills/issues/73)
* **skills:** trim five descriptions under the 1024-char spec cap ([aa03f99](https://github.com/TitusKirch/skills/commit/aa03f990c357d1b5254fbb7669fb8c39b7c029ff)), closes [#96](https://github.com/TitusKirch/skills/issues/96)
* **tituskirch-skills-config:** fix the template-label sweep's premise and its catalog ([bc4b207](https://github.com/TitusKirch/skills/commit/bc4b207bc468bacd0989ccc99b75c7746f7a8d46)), closes [#78](https://github.com/TitusKirch/skills/issues/78)
* **update-deps:** correct the stale note on how merge-deps merges ([bf91391](https://github.com/TitusKirch/skills/commit/bf913913b6c11f2b8f3b572246c5e634c23bf36b)), closes [#79](https://github.com/TitusKirch/skills/issues/79)
* **validate-skills:** add client-extension tier and import frontmatter contract ([9fa93a3](https://github.com/TitusKirch/skills/commit/9fa93a3f5f6aeca2425b7c35a362c30d3afddfd5)), closes [#94](https://github.com/TitusKirch/skills/issues/94)
* **vhs-demo:** measure duration against visible sleeps only ([ff85894](https://github.com/TitusKirch/skills/commit/ff85894743bfc383fc5298f27f12e852331d9540)), closes [#68](https://github.com/TitusKirch/skills/issues/68)
* **work-implement-queue:** cite the specified lock and assignee-guard the reconcile ([cf9971f](https://github.com/TitusKirch/skills/commit/cf9971f19cbd52be30af2cf8b7034b9109c387cf)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-implement-queue:** heartbeat the lock each drain iteration ([dfa05e7](https://github.com/TitusKirch/skills/commit/dfa05e7d9c47980e849e9c9ac4e9a9a9c751d377)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-implement-queue:** keep the reconcile and lock summary consistent ([8d6e001](https://github.com/TitusKirch/skills/commit/8d6e001946c3dd13b1a1c2a814044308f584e9f1)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-implement:** base lock liveness on a refreshed heartbeat, not a probed pid ([e6583fd](https://github.com/TitusKirch/skills/commit/e6583fdff4cb4009405249d5e9030ac3353df61b)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-implement:** document the review rename and lease changeover ([334be57](https://github.com/TitusKirch/skills/commit/334be57445d5115b7b8e56c85bc9b54bb19cb3d3)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **work-implement:** make the reconcile guard operative and migrate the lock ([5c9624e](https://github.com/TitusKirch/skills/commit/5c9624eb9f7bde9f168ded4f8f021423ee628d5a)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-implement:** specify the single-flight lock and guard the reconcile ([d247c1c](https://github.com/TitusKirch/skills/commit/d247c1c0fcdcd2bd2e0880c228acf120282c5899)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-implement:** thread reviewing through the not-ours states ([29fb5f5](https://github.com/TitusKirch/skills/commit/29fb5f5ce26fc97d8a61aecabeec6a89d55911d1)), closes [#100](https://github.com/TitusKirch/skills/issues/100)
* **work-issue:** reconcile working-orphans and close lease and opt-out gaps ([f64bc47](https://github.com/TitusKirch/skills/commit/f64bc471d8b439a39e98daec81c7cf9bcc2c5729)), closes [#68](https://github.com/TitusKirch/skills/issues/68)
* **work-review-queue:** cite the specified separate review lock ([0bf24da](https://github.com/TitusKirch/skills/commit/0bf24da967d601ce71b70b22a3845b1a424b33c0)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-review-queue:** heartbeat the lock each drain iteration ([c003b3f](https://github.com/TitusKirch/skills/commit/c003b3f8476fea8ef1a3ec2fa1cc9cdb0bdf73f0)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-review-queue:** note the migration off the old loose lock ([ce86630](https://github.com/TitusKirch/skills/commit/ce866309e2fa9279067fe3a2a0058434c3e2999e)), closes [#97](https://github.com/TitusKirch/skills/issues/97)
* **work-review:** make the round-count recipe runnable ([9a32494](https://github.com/TitusKirch/skills/commit/9a324949857dcb094aad6e4e568d0c52460820b6)), closes [#72](https://github.com/TitusKirch/skills/issues/72)
* **work-review:** stop an unreadable round count reading as zero ([f1fd7bb](https://github.com/TitusKirch/skills/commit/f1fd7bbdf1cf9bedb563a130a354fe4b769f545f)), closes [#72](https://github.com/TitusKirch/skills/issues/72)
* **write-docs:** check the docs opt-out against the resolved config ([9a8be92](https://github.com/TitusKirch/skills/commit/9a8be929a1624e829831b78187a449ec50e55019)), closes [#71](https://github.com/TitusKirch/skills/issues/71)

## [0.14.0](https://github.com/TitusKirch/skills/compare/v0.13.0...v0.14.0) (2026-07-21)


### Features

* **issue:** constrain issue body to intent, not implementation ([baae26e](https://github.com/TitusKirch/skills/commit/baae26e654df152112ff01ce2afd1f5fc95fb1ba)), closes [#63](https://github.com/TitusKirch/skills/issues/63)
* **issue:** translate title domain terms across languages ([5f15471](https://github.com/TitusKirch/skills/commit/5f15471b02f783d390972015abffbc43af8a55b7)), closes [#64](https://github.com/TitusKirch/skills/issues/64)

## [0.13.0](https://github.com/TitusKirch/skills/compare/v0.12.0...v0.13.0) (2026-07-20)


### Features

* **update-deps:** add Rust/Cargo (src-tauri) support ([26e6677](https://github.com/TitusKirch/skills/commit/26e6677bc0086cb9df831ded8bd97096175c234e)), closes [#60](https://github.com/TitusKirch/skills/issues/60)

## [0.12.0](https://github.com/TitusKirch/skills/compare/v0.11.0...v0.12.0) (2026-07-20)


### Features

* **release:** support multi-stage promotion chains ([79ac3dc](https://github.com/TitusKirch/skills/commit/79ac3dc17310913523c3d99377c6b13c23c0bc9c)), closes [#57](https://github.com/TitusKirch/skills/issues/57)

## [0.11.0](https://github.com/TitusKirch/skills/compare/v0.10.0...v0.11.0) (2026-07-18)


### Features

* **atomic-commit:** reuse convention cache on hash match regardless of age ([222c45f](https://github.com/TitusKirch/skills/commit/222c45f2475cd9e4c9a6be615d4836592c0bf91c)), closes [#53](https://github.com/TitusKirch/skills/issues/53)
* **handoff:** add skill ([ac4007b](https://github.com/TitusKirch/skills/commit/ac4007b72d36eb252bc9da75364c9d8408c27b19)), closes [#44](https://github.com/TitusKirch/skills/issues/44)
* **merge-deps:** add skill ([2a0ae35](https://github.com/TitusKirch/skills/commit/2a0ae3577bd60435fb2833300f707eafa02300db)), closes [#47](https://github.com/TitusKirch/skills/issues/47)
* **release:** add skill ([e26d5a5](https://github.com/TitusKirch/skills/commit/e26d5a5994ba8512c6d34a5214a8c70fc033693b)), closes [#46](https://github.com/TitusKirch/skills/issues/46)
* **release:** make branch promotion opt-in ([c584361](https://github.com/TitusKirch/skills/commit/c58436124b5dbb9e42a18d16aa133964154fc791)), closes [#46](https://github.com/TitusKirch/skills/issues/46)
* **release:** report an unrecognised release tool as unsupported ([4a9a5c5](https://github.com/TitusKirch/skills/commit/4a9a5c5edf068f7ca08d434ec15f21f81dcdebeb)), closes [#46](https://github.com/TitusKirch/skills/issues/46)
* **tituskirch-skills-config:** offer linear.states during work setup ([4582537](https://github.com/TitusKirch/skills/commit/4582537efee305849542e29fd482afb8e14d18c3)), closes [#51](https://github.com/TitusKirch/skills/issues/51)
* **tituskirch-skills-config:** teach setup and drift-check the release section ([4c9086d](https://github.com/TitusKirch/skills/commit/4c9086d5a00a031a906e28e5b144ed0a35016e95)), closes [#46](https://github.com/TitusKirch/skills/issues/46)
* **update-deps:** add skill ([8502724](https://github.com/TitusKirch/skills/commit/85027241f5664597dc937e37ecbcad2a57382a25)), closes [#50](https://github.com/TitusKirch/skills/issues/50)
* **work-issue:** add an explicit Linear lifecycle to workflow state map ([06f79e2](https://github.com/TitusKirch/skills/commit/06f79e228bf87994c3073f30ea430a21b0626c83)), closes [#51](https://github.com/TitusKirch/skills/issues/51)
* **work-queue:** order the queue by dependency in branch:&lt;name&gt; mode ([55f916c](https://github.com/TitusKirch/skills/commit/55f916cddc4ad4f7175fbaf20f8ab9a40c1a75ed)), closes [#34](https://github.com/TitusKirch/skills/issues/34)
* **work-queue:** reconcile issues left in review at the start of a drain ([b401250](https://github.com/TitusKirch/skills/commit/b401250496c0e0fc73135972921e9829a31e08a9)), closes [#52](https://github.com/TitusKirch/skills/issues/52)
* **write-docs:** teach the docs format to record ADRs ([e27f66d](https://github.com/TitusKirch/skills/commit/e27f66d62b15d70c473c957cf0aafa40123b58ab)), closes [#43](https://github.com/TitusKirch/skills/issues/43)


### Bug Fixes

* **work-issue:** align documented label defaults with the real convention ([1181c73](https://github.com/TitusKirch/skills/commit/1181c73d53152eb4076033fb2f60126b036dd652)), closes [#45](https://github.com/TitusKirch/skills/issues/45)
* **work-issue:** make done the human's sign-off instead of the merge ([4ee0f43](https://github.com/TitusKirch/skills/commit/4ee0f4338b40aa15194d3cc4c3ac267dd0f01d8f)), closes [#52](https://github.com/TitusKirch/skills/issues/52)
* **work-issue:** make the lifecycle label operative for eligibility ([ae80a2e](https://github.com/TitusKirch/skills/commit/ae80a2e235cdf11a0322d186c64fcacc64117c32)), closes [#49](https://github.com/TitusKirch/skills/issues/49)
* **work-queue:** surface worker label/body conflicts in the drain report ([391246a](https://github.com/TitusKirch/skills/commit/391246aae7599c22c219c6e757c024573fc63df7)), closes [#49](https://github.com/TitusKirch/skills/issues/49)

## [0.10.0](https://github.com/TitusKirch/skills/compare/v0.9.0...v0.10.0) (2026-07-07)


### Features

* **write-docs:** rule out subject-matter sections in the docs catalogue ([aeadce6](https://github.com/TitusKirch/skills/commit/aeadce6f53e9aa21f0e743158644b71522afa8cf))

## [0.9.0](https://github.com/TitusKirch/skills/compare/v0.8.0...v0.9.0) (2026-07-07)


### Features

* **skills:** allow disabling issue and pr via config false ([8e19c93](https://github.com/TitusKirch/skills/commit/8e19c93af49195b9da1f77b45fb0e7f214e8ef8a))
* **tituskirch-skills-config:** gate backend selection and harden schema loading ([500a0ff](https://github.com/TitusKirch/skills/commit/500a0fff35150447acaecd0e123321da88ab4787))

## [0.8.0](https://github.com/TitusKirch/skills/compare/v0.7.0...v0.8.0) (2026-07-07)


### Features

* **atomic-commit:** flag stale commit.scopeVocab in the plan ([fc34a8b](https://github.com/TitusKirch/skills/commit/fc34a8b1d3279518abd401f06e14cb232f61308f))
* **atomic-commit:** never type a release-relevant change as refactor ([cddae4f](https://github.com/TitusKirch/skills/commit/cddae4fd41de6c4523f0cfc0fcb1e2d2a4761afa))
* **issue:** pin the repo-scope label on linear create ([209cbe5](https://github.com/TitusKirch/skills/commit/209cbe5154643b3a8dddd10e921705b8c65ef1aa))
* **skills:** add commit scope overrides and per-skill instructions ([228d33c](https://github.com/TitusKirch/skills/commit/228d33c6e9cb208d5b62ea426c7af334d9c1e4c8))
* **skills:** add work-issue and work-queue skills ([c078c5d](https://github.com/TitusKirch/skills/commit/c078c5d784588a80ed9470cf197c5fb9d2337cdf))
* **tituskirch-skills-config:** add skill ([ad63981](https://github.com/TitusKirch/skills/commit/ad63981425b5c2a2ca74f0bc669ce6d5179460ec))
* **write-docs:** allow disabling docs via config ([cd345cb](https://github.com/TitusKirch/skills/commit/cd345cb90fe2219a28513f7c3e82dd6523aca0ea))


### Bug Fixes

* align dependabot labels to the stack: convention ([e30f0fd](https://github.com/TitusKirch/skills/commit/e30f0fd37986c2afe73712ed09d79eaf8fbb66e7))
* **work-queue:** correct stale skill name in config schema ([a07d489](https://github.com/TitusKirch/skills/commit/a07d489d94f2b586df33ddf7a87aaf9a60aebfa8))

## [0.7.0](https://github.com/TitusKirch/skills/compare/v0.6.0...v0.7.0) (2026-06-23)


### Features

* **write-docs:** trigger proactively on final feature approval ([adabefe](https://github.com/TitusKirch/skills/commit/adabefe2380198b8debd6b1535d07f8cf1643394))


### Bug Fixes

* **write-readme:** declare allowed-tools ([c1fdf29](https://github.com/TitusKirch/skills/commit/c1fdf29420d629014c270f01bf5fadeb94748171))

## [0.6.0](https://github.com/TitusKirch/skills/compare/v0.5.1...v0.6.0) (2026-06-21)


### Features

* **atomic-commit:** reference the issue when in issue context ([49d7eee](https://github.com/TitusKirch/skills/commit/49d7eeef5f82aae237c83dba228ef8c660e8c4a7))
* **issue:** ship a built-in label denylist ([a4325a8](https://github.com/TitusKirch/skills/commit/a4325a8186a3d61e000835a82e88b673ef4d4ab7))
* **issue:** support a label exclude list ([bec0dff](https://github.com/TitusKirch/skills/commit/bec0dffff5843fc093b134ae9f9eff3d47b8a9f2))
* **pull-request:** close linked issues with keywords ([5d1084a](https://github.com/TitusKirch/skills/commit/5d1084a4aa681108c44ecd3669ac7c8770613ba7))


### Bug Fixes

* **issue:** drive label exclusions from config only ([15bac96](https://github.com/TitusKirch/skills/commit/15bac9663515651d7293e6951bc76c7abf0c5446))
* **issue:** keep field metadata out of the issue body ([a842112](https://github.com/TitusKirch/skills/commit/a8421122b17dbb0e0999577255024b85cfd859b9))
* **issue:** keep issue titles short and scannable ([1b85a86](https://github.com/TitusKirch/skills/commit/1b85a86a9ffba0e011ab2646f06ad9f16c5b085f))

## [0.5.1](https://github.com/TitusKirch/skills/compare/v0.5.0...v0.5.1) (2026-06-21)


### Bug Fixes

* **skills:** drop colon-space from descriptions so skills.sh parses them ([894bb57](https://github.com/TitusKirch/skills/commit/894bb5700736a0cfb11e683ffa816c6e0a1b3495))

## [0.5.0](https://github.com/TitusKirch/skills/compare/v0.4.0...v0.5.0) (2026-06-21)


### Features

* **atomic-commit:** cache detected conventions per repo ([bead906](https://github.com/TitusKirch/skills/commit/bead906c59085d30d70eb7ec06f4f983328224ad))
* **atomic-commit:** move convention cache to shared namespace ([9bffdd0](https://github.com/TitusKirch/skills/commit/9bffdd087543732a45d76a840922e4092d0822b8))
* **atomic-commit:** require feat/fix for release-relevant changes ([c223b4c](https://github.com/TitusKirch/skills/commit/c223b4c60b0bd7bf9bb958e3837df1501f8fc435))
* **atomic-commit:** support a commit.language config override ([2e3556f](https://github.com/TitusKirch/skills/commit/2e3556fc145cb9b39d555d3d6a4fcbcaa280d4a6))
* **gh-pull-request:** add skill ([03e88f7](https://github.com/TitusKirch/skills/commit/03e88f735a0b0f687ecbd8ee902df6a363d403b3))
* **gh-pull-request:** reuse the shared convention cache ([84fed49](https://github.com/TitusKirch/skills/commit/84fed4910d0e1bf9a1c82b17464969078f040f6a))
* **issue:** add skill ([753384e](https://github.com/TitusKirch/skills/commit/753384e0c3b7d6dfcae4803cc17183c40ad1a9e3))
* **pull-request:** rename gh-pull-request and read pr.backend ([635a1c4](https://github.com/TitusKirch/skills/commit/635a1c4afd0038a7af822007d87e9b12cd7cfb6d))
* **skills:** add docs config section to the shared schema ([40468b8](https://github.com/TitusKirch/skills/commit/40468b85539156a858b94ccb2c39c63e895b520a))
* **skills:** add shared .tituskirch-skills.json config schema ([b1b5d0e](https://github.com/TitusKirch/skills/commit/b1b5d0e1b3a49e982092c95686a67eb5be3912d8))
* **skills:** generate registry from SKILL.md frontmatter ([911e626](https://github.com/TitusKirch/skills/commit/911e626bde63249cc4e0deda5e2931e2065911f6))
* **write-docs:** add skill ([65343aa](https://github.com/TitusKirch/skills/commit/65343aa63ed7cbafe0ce7b39582891ea823ff040))


### Bug Fixes

* **atomic-commit:** forbid AI/agent attribution in commit messages ([ca3d432](https://github.com/TitusKirch/skills/commit/ca3d432638cd4a7f2cabbd99727a2e7291149755))
* **atomic-commit:** refine commit-signing guardrails ([2385e77](https://github.com/TitusKirch/skills/commit/2385e77d2df6ed8bc688a4bd03ed713b33a6f78a))
* **atomic-commit:** respect commitlint body-max-line-length ([0954631](https://github.com/TitusKirch/skills/commit/0954631719b964cffd337d4529eb92eaf717dd9c))
* **issue:** handle Linear's lack of repo issue templates ([252228c](https://github.com/TitusKirch/skills/commit/252228ce3882e5e0284edb3e7c701db684844077))
* **issue:** pin the verified GitHub sub-issues API ([d26d977](https://github.com/TitusKirch/skills/commit/d26d977d9df6e2b8671a7a5f19e45a8d43bc6f7c))
* **skills:** accept any language value, not just en/de ([b270276](https://github.com/TitusKirch/skills/commit/b27027661aa48a961258ea4c1cb2040227030a97))

## [0.4.0](https://github.com/TitusKirch/skills/compare/v0.3.0...v0.4.0) (2026-06-19)


### Features

* add package.json keywords ([96a4ca0](https://github.com/TitusKirch/skills/commit/96a4ca0c7316f48c36ac36bc1e64b7325b256561))
* add package.json keywords ([#10](https://github.com/TitusKirch/skills/issues/10)) ([ccf1e7b](https://github.com/TitusKirch/skills/commit/ccf1e7b159abad5716158e0beb38163d8dced761))
* **atomic-commit:** add skill ([40042a5](https://github.com/TitusKirch/skills/commit/40042a55eb3ddd84a55c1fd01e62f5afce4e1fed))
* **compact-readme:** add skill ([256d5ba](https://github.com/TitusKirch/skills/commit/256d5bab02698cd4d8c068458bd13c24d022bebd))
* **vhs-demo:** add skill ([2390a67](https://github.com/TitusKirch/skills/commit/2390a67e4614ecc389d3c0b52acfba7f9e627f61))


### Bug Fixes

* **dependabot:** match managed area:* label names ([4663d34](https://github.com/TitusKirch/skills/commit/4663d34025e54e5e330092bcbd2d64e7a9cd4f79))

## [0.3.0](https://github.com/TitusKirch/skills/compare/v0.2.0...v0.3.0) (2026-05-25)


### Features

* **ci:** run release-please under the kirchDev Release App ([#6](https://github.com/TitusKirch/skills/issues/6)) ([3ab039c](https://github.com/TitusKirch/skills/commit/3ab039cfc8a697f41865ecc2502f47ae926d9f29))

## [0.2.0](https://github.com/TitusKirch/skills/compare/skills-v0.1.0...skills-v0.2.0) (2026-05-23)


### Features

* add claude-plugin manifest to activate skills bundle ([b31bb48](https://github.com/TitusKirch/skills/commit/b31bb48c72cb5683c4bdeafbb8be85e16dc5c910))
* add link/list/unlink scripts for local skill activation ([0b77c66](https://github.com/TitusKirch/skills/commit/0b77c66b95faa26ef5f0c4676216365fe9fc242c))
* add skills.sh install-count badge ([9de53f4](https://github.com/TitusKirch/skills/commit/9de53f4158b01d9eedfa6e20db3dc4675d3e1091))
* scaffold skills directory with example-skill template ([73d71b7](https://github.com/TitusKirch/skills/commit/73d71b721541fc4479d70e3821155734cbf99c70))
* **write-readme:** add Bun engine badge template ([3947ec9](https://github.com/TitusKirch/skills/commit/3947ec97ea3c32c45eea3cb0c22c1bffcaa73180))
* **write-readme:** add skill for generating kirchDev-style READMEs ([07f34d0](https://github.com/TitusKirch/skills/commit/07f34d0e20657113ed9034db0e533b24fc12cc41))
* **write-readme:** expand REFERENCE catalogue ([#4](https://github.com/TitusKirch/skills/issues/4)) ([aac814e](https://github.com/TitusKirch/skills/commit/aac814e62c50ef3b9da69c2eaaf8f2ea83734bcc))
* **write-readme:** fix badge color palette and require gap report ([0580373](https://github.com/TitusKirch/skills/commit/0580373932a2bb5ebd053f459aee4503f949fbf4))
