# Changelog

# 0.51.0 (2027-01-02)

## ⚠ BREAKING CHANGES

- **prune-adrs:** preserve published ADR identifiers (#1058, [b1ab54e](https://github.com/tituskirch/skills/commit/b1ab54e21b50aa2397efab2f51859ede5266fe02))

## Features

- **supervise-repo:** explore a named build on request (#999, [e296aef](https://github.com/tituskirch/skills/commit/e296aefc3ccf2a5ae5ce04bea2549e8491c5a051))
- **captain:** add skill (#1036, [b11051e](https://github.com/tituskirch/skills/commit/b11051e0ed7c61ea8f7b19304aaf07d3dc7b8258))
- **recover-ci:** add skill (#1070, [132b854](https://github.com/tituskirch/skills/commit/132b8545570b21003cc167dddbc7018c9561e12d))
- **refine-issue:** bind GitHub plans to maintainer comments (#1008, [210ca31](https://github.com/tituskirch/skills/commit/210ca31a059dafd76f7813a1cb2bd9a351a7b389))
- **triage-issue:** add skill (#1069, [3e19d38](https://github.com/tituskirch/skills/commit/3e19d38469a9d300b0024f8b4500b89a061ad794))
- **recover-ci-queue:** add skill (#1073, [5735750](https://github.com/tituskirch/skills/commit/5735750465073ad9c130c8975167006c51b30318))
- **deliver-issue:** add protected delivery for one accepted PR (#1076, [1916fb3](https://github.com/tituskirch/skills/commit/1916fb3b750e9d79f745a576b94f3cf31e0a38e8))
- **deliver-issue-queue:** add skill (#1079, [21bf302](https://github.com/tituskirch/skills/commit/21bf3020c3d3df5154516b76b86149f7cc2055ac))
- **atomic-commit:** close resolved issues on direct delivery (#1030, [de8224e](https://github.com/tituskirch/skills/commit/de8224e2c61633ddba2b9138fa08ef60196ba2ac))
- **skills:** document ownership of product skills (#1009, [87b34fd](https://github.com/tituskirch/skills/commit/87b34fd7c5c416c85665d9c72ae74d22080672d2))
- **work:** share admission turns and isolate provider recovery (#1055, [6faaddf](https://github.com/tituskirch/skills/commit/6faaddfc79b5dbef3c2c137eb63322afbbd91bbf))
- **maintain-repo:** overlap independent checks and isolated trials (#1062, [6d09363](https://github.com/tituskirch/skills/commit/6d0936324394932bc3179a7cb29ecc1d5280a5f4))
- **implement-issue:** share local capacity across clones (#1066, [d4121c5](https://github.com/tituskirch/skills/commit/d4121c564c187fc34880edb2fd3d6701a9983479))
- **implement-issue:** coordinate shared provider budgets across environments (#1067, [9062227](https://github.com/tituskirch/skills/commit/9062227526c21ed6302edb1adc0b1f910a5b8d9f))
- **release:** resume PR observation from verified host events (#1054, [665d332](https://github.com/tituskirch/skills/commit/665d332b0b1d7fc9cf31eb4da59dc3d223792234))
- **triage-issue-queue:** add skill (#1078, [48547b6](https://github.com/tituskirch/skills/commit/48547b67c996621c39aebf271789287db45649be))
- **implement-issue:** bind T3 writers to isolated worktrees (#1064, [96a64cd](https://github.com/tituskirch/skills/commit/96a64cd99b629b55a4df685dfb810632525d0974))
- **issue:** honor explicit create and update requests after preview (#1057, [28058f6](https://github.com/tituskirch/skills/commit/28058f608abf3856da918bb7420be9422e47d3b0))
- **captain:** coordinate optional queue watchers (#1081, [390df96](https://github.com/tituskirch/skills/commit/390df960b839ef2c191452dd095a142f22a08f2c))
- **refine-issue-queue:** allow replacement for one attended drain (#1034, [f5792a8](https://github.com/tituskirch/skills/commit/f5792a8bb28bc61a3d4fc38894cdd338a93c1404))
- **handoff:** continue sessions without publishing local work (#1053, [8125e97](https://github.com/tituskirch/skills/commit/8125e97f884a213b44a30733a106797daef06ae2))
- **explore-behavior:** offer confirmed findings as issue drafts (#1052, [7161d2a](https://github.com/tituskirch/skills/commit/7161d2a84e8fef4ef000a9b9334adbed96f27381))
- **pull-request:** verify native creation and thread linking (#1065, [8114897](https://github.com/tituskirch/skills/commit/81148979e40088cb8b0ec6d8ef703be47f206f4b))
- **issue:** prefer verified native GitHub operations (#1063, [0ad45d6](https://github.com/tituskirch/skills/commit/0ad45d677f6fc9375b8ff8b92b3bdd1e5b84946c))
- **refine-issue-queue:** share admission with triage (#1068, [8f0e662](https://github.com/tituskirch/skills/commit/8f0e66206394389535b1c9756c96cc7118185b67))
- **implement-issue-queue:** prefer independent work at equal priority (#1035, [e6bc9a9](https://github.com/tituskirch/skills/commit/e6bc9a96e0fd819cbeb79c8ea171cf970c9aaccd))

## Bug Fixes

- **captain:** run dependency preflight and restore ambiguous excerpt coverage (#1071, [2537330](https://github.com/tituskirch/skills/commit/2537330024aef9d3880fa9fb274ff4c4f9cc3e60))
- **supervise-repo:** bind exploration to the plan and attempt (#1072, [b2883fb](https://github.com/tituskirch/skills/commit/b2883fb627fbe57c4b9f3962bb83d1054be34f76))
- **update-tituskirch-skills:** bind migration confirmation to the selected project store (#1056, [5f051a4](https://github.com/tituskirch/skills/commit/5f051a4e4490567d06655568efd6fac1e43f4132))
- **atomic-commit:** reuse convention samples while history and policy match (#1059, [a5bea69](https://github.com/tituskirch/skills/commit/a5bea695e948d9940405cd8bfcaa61278c50deec))
- **implement-issue:** continue authorized work across scheduling boundaries (#1080, [2e1a0ff](https://github.com/tituskirch/skills/commit/2e1a0ff1c1726856113becd342b8a9d9b4ad563e))
- **maintain-repo:** show setup reminders only for unmet requests (#1060, [e2789fa](https://github.com/tituskirch/skills/commit/e2789fab27793eee16ce94097cfbf1bf2b9bee8f))
- **implement-issue:** preserve runtime scopes across worker launches (#1010, [32fb72f](https://github.com/tituskirch/skills/commit/32fb72fa20a54561fb2c66156f25eb45b3891a9b))
- **refine-issue-queue:** verify completed workers from sparse T3 listings (#1012, [ce428ce](https://github.com/tituskirch/skills/commit/ce428ce603420d6df5a61b1ffc77a67b92f13eda))
- **refine-issue-queue:** name the owner of the pair instructions (#1085, [bd436ba](https://github.com/tituskirch/skills/commit/bd436ba3d715066534433f4d79788f3673b7695f))
- **deps:** bump the npm-minor-patch group across 2 directories with 9 updates (#992, [f558fda](https://github.com/tituskirch/skills/commit/f558fdaf672815011dd1a55c60ce1e5778568c18))
- **deps:** bump glob from 14.0.8 to 14.0.9 in /apps/www (#1075, [f6b7d2f](https://github.com/tituskirch/skills/commit/f6b7d2f7d37f281ace1c16ee31519623b117c57f))

# 0.50.0 (2026-12-30)

## Features

- **skills:** report recurring review fixes as prevention candidates (#949, [6dc0136](https://github.com/tituskirch/skills/commit/6dc01365aa8c9bc2f6b092dc649792561e097741))
- **verify-behavior:** keep outcome evidence traceable across handoffs (#950, [8e50465](https://github.com/tituskirch/skills/commit/8e50465401cdbef233c6eec2750a7d6a10084f25))
- **prevent-regressions:** check project boundaries and allowed imports (#951, [899d0f0](https://github.com/tituskirch/skills/commit/899d0f0c49678ba2d23356765408b460f86def50))
- **work:** reuse unchanged inputs within a worker (#954, [bf7a362](https://github.com/tituskirch/skills/commit/bf7a3627957e6a25dff1b3171fa073775fa56929))
- **skills:** reuse visible guidance in the shared preview (#956, [2d0d1b6](https://github.com/tituskirch/skills/commit/2d0d1b6124281bdd0c0e7c9bc06be2a35aae6558))
- **work:** probe downstream assumptions through unchanged callers (#958, [53c5821](https://github.com/tituskirch/skills/commit/53c582176ee21a8848b57798f7a814e990461dc5))
- **optimize-ci,report-loop:** validate benchmark claims (#959, [d606144](https://github.com/tituskirch/skills/commit/d60614407fd5b95403ea0f4e3c2ba685a561d190))
- **work:** scope queue and supervisor reads to each decision (#962, [4765818](https://github.com/tituskirch/skills/commit/4765818707c57888941e6b96da7ed595998aee89))
- **explore-behavior:** add bounded exploratory testing (#964, [7fc1057](https://github.com/tituskirch/skills/commit/7fc1057f1f6f1c832da162d21b2152beb726c96f))
- **implement-issue:** scope worker briefs and verify follow-up threads (#965, [5feb550](https://github.com/tituskirch/skills/commit/5feb550573570893c4f677b3b166cddf22fe3ab3))
- **verify-behavior:** verify state transitions in project journeys (#966, [40081e3](https://github.com/tituskirch/skills/commit/40081e39848dca538e9217b62e5454419672e366))
- **report-skill-friction:** report missed activations and skipped checks (#967, [242d295](https://github.com/tituskirch/skills/commit/242d295fd1038ac947e54196e22476c5a38143c1))
- **refine-issue:** check consequential assumptions before planning (#968, [b87b043](https://github.com/tituskirch/skills/commit/b87b043e9ba73ebec707d04b901c06a90ca101de))
- **skills:** look for an existing path before adding a wrapper (#969, [98614de](https://github.com/tituskirch/skills/commit/98614de725ce46470d5c23258dc08bcea67ea98c))
- **implement-issue:** check repeatable edits before scaling a migration (#970, [83d2e09](https://github.com/tituskirch/skills/commit/83d2e095f8a3bcd32e966bd14a85d2c47de53bb8))
- **work:** verify callers before retiring legacy APIs (#971, [1b8d691](https://github.com/tituskirch/skills/commit/1b8d691cfc8ecb892dd0fef6a25986dd206d98d1))
- **work:** identify invalid domain states before implementation (#972, [813031a](https://github.com/tituskirch/skills/commit/813031aedd4eed57e105e46a4ff369ec3daeec35))
- **skills:** trace external values to their validation owner (#973, [b3ef869](https://github.com/tituskirch/skills/commit/b3ef869599660a80e920b5dc1d5d44c342da46a5))
- **prune-instructions:** add skill (#974, [03297ea](https://github.com/tituskirch/skills/commit/03297ea1f3a73e23cd38ec132a81de97fb104906))
- **maintain-formal-verification-skill:** add skill (#975, [bad2e71](https://github.com/tituskirch/skills/commit/bad2e7116bb42603b7f1ff0770e1d8a90c471d6a))
- **model-check:** add skill (#976, [eb3bd4a](https://github.com/tituskirch/skills/commit/eb3bd4ae9c373ba0256e84311d8f89416fac3c8b))
- **report-loop:** compare token usage, rework and delegation costs (#978, [07467b4](https://github.com/tituskirch/skills/commit/07467b43686d0f70cf0af9843d33fdb257b052f7))
- **prune-comments:** audit why workarounds and suppressions exist (#979, [dc952d7](https://github.com/tituskirch/skills/commit/dc952d7cb21113bbec73738963b076bfba250172))
- **create-formal-verification-skill:** add skill (#980, [09e0380](https://github.com/tituskirch/skills/commit/09e03804cd4f1d378c836e621645fe64e4ec5af7))
- **release:** detect stalled checks on watched PRs (#983, [b798a47](https://github.com/tituskirch/skills/commit/b798a47ef8e2b462117a4634079e8f9655cd4f70))
- **implement-issue-queue:** share two slots when the provider omits its start count (#984, [98a9866](https://github.com/tituskirch/skills/commit/98a9866eb8681470185f7798773877f9028c996b))
- **write-docs:** put a docs section first without moving files (#987, [e2077f5](https://github.com/tituskirch/skills/commit/e2077f524194018972f16905c081c1d2b6c3486d))
- **write-contributing:** derive the Rust minimum and toolchain separately (#988, [ca1ae45](https://github.com/tituskirch/skills/commit/ca1ae45cfe5fe34ac32fee2a48f4b7dea8b81569))
- **release:** show push runs on the release branch before merging (#989, [7b771d9](https://github.com/tituskirch/skills/commit/7b771d90781ee4d2dacaa8a7191a58aeae9beeca))

## Bug Fixes

- **work:** reduce issue discovery context (#952, [0070281](https://github.com/tituskirch/skills/commit/007028159a653cd72e776e7e1e7e9de53f0b81b0))
- **supervise-repo:** preserve peer deadlines during waits (#955, [14cd1c6](https://github.com/tituskirch/skills/commit/14cd1c6df93deb4ce4f9bfb6aa7e4b9aba39afb8))
- **refine-issue:** finalize confirmed proposal publications (#957, [08f44f5](https://github.com/tituskirch/skills/commit/08f44f521cfcc9681295d0a378d24b64271a59dc))
- **optimize:** separate measured gains from bottleneck explanations (#961, [05d957b](https://github.com/tituskirch/skills/commit/05d957bf3d7e6c80f93c69993a2007853844e8ff))
- **implement-issue:** verify interrupted GitHub handoffs (#963, [7576842](https://github.com/tituskirch/skills/commit/75768421897f3152c25067692b88fe48d229dd2a))
- **evals:** read each fixture file through one check (#994, [f236fd0](https://github.com/tituskirch/skills/commit/f236fd063f9edb54815f2b705a99cdf994938d6f))
- **evals:** follow the reworded guidance in the removal trials (#995, [5e610a3](https://github.com/tituskirch/skills/commit/5e610a34bce84d76b01f055f9c7e1796cc8e61ae))

# 0.49.1 (2026-12-29)

## Bug Fixes

- **work:** take the tracker from the verified origin by default (#918, [ef78e1a](https://github.com/tituskirch/skills/commit/ef78e1a25c5ce7b1cf1406f80cbe29aed6ad4848))

# 0.49.0 (2026-12-29)

## Features

- **catch-up:** add skill (#899, [e89257d](https://github.com/tituskirch/skills/commit/e89257d4faee6ac0ece2922b92d72b8dca7c5e8d))

# 0.48.0 (2026-12-28)

## Features

- **refine-issue:** iterate on open questions before asking (#895, [0871950](https://github.com/tituskirch/skills/commit/0871950524391155f3463a71c2a6570d753a8467))

## Bug Fixes

- **refine-issue-queue:** verify saved proposals in every store (#894, [0c803fc](https://github.com/tituskirch/skills/commit/0c803fc6a28935c6bb82a15f1febab85c14b5087))

# 0.47.0 (2026-12-25)

## ⚠ BREAKING CHANGES

- **skills:** require the shared core under its new name (#885, [20f20df](https://github.com/tituskirch/skills/commit/20f20df9210c67cf6cec67d11008d93656e5ca60))

## Bug Fixes

- **update-tituskirch-skills:** make the shared core installable with npx and mise (#879, [3d694f0](https://github.com/tituskirch/skills/commit/3d694f08f5341f09ceb454c96f7c75fb4f94297b))
- **update-tituskirch-skills:** repair the core for every client and when damaged (#883, [3b7b1ae](https://github.com/tituskirch/skills/commit/3b7b1ae1285d92647604ae7df91d32ffd04c22b3))
- **update-tituskirch-skills:** rename the shared core to tituskirch-skills-core (#884, [90d2420](https://github.com/tituskirch/skills/commit/90d24209d97831c7e4a27268e2db090b69f17d56))
- **update-tituskirch-skills:** name the scope rule in the repair command (#886, [8b3df49](https://github.com/tituskirch/skills/commit/8b3df491acf82f8f69f2d36df35218e2f1d2a453))

# 0.46.1 (2026-12-23)

## Bug Fixes

- **write-docs:** never quote a secret in a report (#875, [77b57d6](https://github.com/tituskirch/skills/commit/77b57d6561d438b75f3612561ad1cb584020b4ac))
- **deps:** update hono for the docs site (#874, [4780a9a](https://github.com/tituskirch/skills/commit/4780a9a417a0fc1e5917d104e65e869635d60dcb))

# 0.46.0 (2026-12-23)

## ⚠ BREAKING CHANGES

- **skills:** delegate work through T3 Code (#858, [d4182b4](https://github.com/tituskirch/skills/commit/d4182b4941acbd5f2070e29a2effd2b3289b4801))
- **implement-issue:** accept T3 Code setup and subscription sign-ins (#868, [e49b21a](https://github.com/tituskirch/skills/commit/e49b21a1f1c180f39a1aaca2d05fffcee5f18507))
- **update-tituskirch-skills:** update skills and config in one run (#870, [441c895](https://github.com/tituskirch/skills/commit/441c8950e538bbbb2d1a36fcff3ba2646da28060))

## Features

- **refine-issue:** ask independent questions together (#864, [521718e](https://github.com/tituskirch/skills/commit/521718eca61a593ad95b5e549e76b8d2fbadc38b))
- **pull-request:** use an approval that already covers publishing (#862, [d832dde](https://github.com/tituskirch/skills/commit/d832ddefcb1953ee4b4fd65a9b8125ea25cc2525))
- **compact-readme:** use one fixed layout instead of asking for a level (#863, [5c07407](https://github.com/tituskirch/skills/commit/5c07407633cd17d6de3c008abe9a455a804774c4))
- **skills:** show the unit result only in delegated runs (#867, [7655e24](https://github.com/tituskirch/skills/commit/7655e24d408b46cbd804b258e7aa1cfe5f6c273f))
- **maintain-repo:** run maintenance in a worktree from the detected base (#866, [4741269](https://github.com/tituskirch/skills/commit/4741269e6d7a572a686884bab6c6d24beb885fa9))
- **implement-issue:** read only the sections a direct run needs (#872, [c97c989](https://github.com/tituskirch/skills/commit/c97c9895a5eb59e316264b4872afd0b1bfec02b7))
- **maintain-repo:** let a maintenance request approve its routine work (#873, [4a0a4ab](https://github.com/tituskirch/skills/commit/4a0a4ab8cfa70b2fec68e5757c86617332649b6f))

## Bug Fixes

- **deps:** bump es-toolkit from 1.52.0 to 1.54.0 (#848, [ec5b773](https://github.com/tituskirch/skills/commit/ec5b7735d27464ea11f14a1c2248b6c139dbc467))

# 0.45.0 (2026-12-22)

## ⚠ BREAKING CHANGES

- **tituskirch-skills-setup:** make setup the suite entry point (#640, [29e9cbe](https://github.com/tituskirch/skills/commit/29e9cbec970cfcc4f4de3dc8cf311dace52e6fea))
- **review-issue:** make review progress govern rework (#708, [5079c24](https://github.com/tituskirch/skills/commit/5079c24a64cd548a1c7c88b2f48cc5ac86d804f3))
- **release:** make stages the sole promotion path (#732, [06dd007](https://github.com/tituskirch/skills/commit/06dd0075d8294dc3671145afd35629d8cba077a7))
- **write-docs:** derive sections from reader tasks (#733, [2173c0c](https://github.com/tituskirch/skills/commit/2173c0c4b2d07fe816044bf6f6a23ef119cdf9b4))
- **skills:** enforce shared batch allowances (#739, [d8d6f94](https://github.com/tituskirch/skills/commit/d8d6f94ff3e8b6eb96d621c991cc9a21a63c784f))
- **skills:** verify forge destinations from git (#740, [106ed83](https://github.com/tituskirch/skills/commit/106ed8320180eb803df5b9baf15ac22e6de3b7fc))
- **skills:** share work-loop helpers through the core (#742, [60aa943](https://github.com/tituskirch/skills/commit/60aa9434e23e0af1cb70b7d9d5510ff521c9c78e))
- **skills:** use one committed project config and verify worker launches (#832, [c2d8341](https://github.com/tituskirch/skills/commit/c2d8341836fbd6c2d14187c4ade9e684d4a129e4)) [#823](https://github.com/tituskirch/skills/issues/823)

## Features

- **implement-issue:** streamline implementation and review reads (#633, [5b234bd](https://github.com/tituskirch/skills/commit/5b234bd7c2059f06ddbe034d558ce812a83a805c))
- **implement-issue-queue:** preview reclaimable scratch (#630, [2d1e9f1](https://github.com/tituskirch/skills/commit/2d1e9f1fc3afef89ae4dd22ad3bab76b5a4e32af))
- **prune-branches:** report protection and clean up stale worktrees (#621, [207a57f](https://github.com/tituskirch/skills/commit/207a57fa3b37ba547530d1689531c85c626786be))
- **write-docs:** guide Duxt homepage content bands (#619, [98319c9](https://github.com/tituskirch/skills/commit/98319c9a2717707b89f7d3a944d9a462ee16c4c0))
- **skills:** check local skill link drift (#623, [53838c8](https://github.com/tituskirch/skills/commit/53838c83cf31d0546f9e207a2836e6c8963f7a06))
- **refine-issue:** define supported evaluator inputs (#625, [d76635d](https://github.com/tituskirch/skills/commit/d76635de787c0f864d856cf63c9a4b3eff7bd2e6))
- **implement-issue:** verify related cases before handoff (#626, [a08c3f6](https://github.com/tituskirch/skills/commit/a08c3f60f83f02434a153cca22576443196b7a5d))
- **review-issue:** explain recurring blockers at escalation (#627, [b858b05](https://github.com/tituskirch/skills/commit/b858b05fdbe37fe3cb34d36be29a9b968eb3717e))
- **report-loop:** measure token usage per accepted issue (#632, [e99cfb3](https://github.com/tituskirch/skills/commit/e99cfb37eab232ddc7690ad4b4b8017f505a506f))
- **configure-tituskirch-skills:** support YAML config layers (#624, [c4ad785](https://github.com/tituskirch/skills/commit/c4ad7850ae687b85470fd5b6e8739d5672bb0418))
- **skills:** shorten the evaluation guide and derive fixture counts (#628, [5df8448](https://github.com/tituskirch/skills/commit/5df84489a8b8d76b7bbfad383b36fb4e8e446574))
- **write-docs:** verify site links against published docs (#622, [28f66a7](https://github.com/tituskirch/skills/commit/28f66a7c5e4d2d2d08b99ea7f286b70275c4996c))
- **skills:** document suite and CLI naming trade-offs (#637, [0cdc985](https://github.com/tituskirch/skills/commit/0cdc985a58dc48b8cb4aa6dd7eda556475f9fa90))
- **review-issue:** recognize proven late CI label mirrors (#638, [6949a6e](https://github.com/tituskirch/skills/commit/6949a6eb1971f9e9a2b31b5b7dc0917f73a80c0f))
- **unslop:** add diff-scoped review skill (#639, [8695bb2](https://github.com/tituskirch/skills/commit/8695bb21f90fb9fc4abcde809780c24f376cc670))
- **skills:** declare and preflight skill dependencies (#641, [7513cdb](https://github.com/tituskirch/skills/commit/7513cdbca71076d9f7b80a50a82758494f3c505a))
- **modernize-pr:** reassess open pull requests (#671, [14acaf0](https://github.com/tituskirch/skills/commit/14acaf086f5d43eed9e149de548fbf50cc7987c1))
- **prevent-regressions:** assess tools for repeated repairs (#674, [b517dab](https://github.com/tituskirch/skills/commit/b517dab860fd57f6ac0cc3d54f7fa15957cb8d5a))
- **pull-request:** lead with the problem and verification (#677, [119101f](https://github.com/tituskirch/skills/commit/119101f7e97cdb830d6279dbc59d216cc43b4394))
- **handoff:** recheck the goal before resuming (#675, [7850f07](https://github.com/tituskirch/skills/commit/7850f07daa5504c0211a0e351d9842224c08d9b4))
- **implement-issue:** compact routine work-loop output (#634, [3e79c09](https://github.com/tituskirch/skills/commit/3e79c0982a415e7f609286bae1e22e5eaf795bb9))
- **solve-problem:** test shared assumptions after repeated failures (#676, [9a7f865](https://github.com/tituskirch/skills/commit/9a7f865c900dfa8339ddaedae2113d3c7f4a194c))
- **review-issue:** focus follow-up reviews (#672, [a54689e](https://github.com/tituskirch/skills/commit/a54689edc72f059ac88a999197ec16e5d92a993a))
- **skills:** evaluate model and reasoning effort by task (#687, [f17df1a](https://github.com/tituskirch/skills/commit/f17df1a5b36d31fdbf95c6f3fc68328d7f7316c3))
- **issue:** split plans into verifiable increments (#688, [3e1d682](https://github.com/tituskirch/skills/commit/3e1d682dc85023fb2051c67c5492c3491b953ebd))
- **refine-issue:** resolve ambiguous domain terms in context (#685, [df12b62](https://github.com/tituskirch/skills/commit/df12b62572397461bd0fe8494bb38ad059ac3f61))
- **implement-issue:** consider simpler changes before adding abstractions (#678, [9050e60](https://github.com/tituskirch/skills/commit/9050e60af7987c76e2098cb792dd90297ba1e299))
- **write-docs:** evaluate pull request work tracking (#680, [478af9c](https://github.com/tituskirch/skills/commit/478af9c63e04e7986c1c75d5c7f1a0cce57b35f8))
- **implement-issue:** deduplicate work-loop progress (#691, [191204c](https://github.com/tituskirch/skills/commit/191204c298efc2902c91de77847708a6b8c206b5))
- **skills:** pilot shared config resolution (#692, [84fcc12](https://github.com/tituskirch/skills/commit/84fcc12d99e6c8a885c14320d2acdf1c4fe3fd2b))
- **verify-behavior:** support project user journeys (#684, [ce1d3f0](https://github.com/tituskirch/skills/commit/ce1d3f0731e66141293d95f5791d1420b4e6aab1))
- **decide:** resume planning decisions across sessions (#699, [4a61c08](https://github.com/tituskirch/skills/commit/4a61c08feee1dffe89fbf254bbfbbbc99f7f3dd5))
- **skills:** measure evaluation noise with identical pairs (#689, [00a7a10](https://github.com/tituskirch/skills/commit/00a7a104caade82ce3b529b3dad5cc45055fc6ae))
- **tituskirch-skills-setup:** convert config between JSON and YAML (#679, [8408e57](https://github.com/tituskirch/skills/commit/8408e571e0169e9f95ec87b03abed3d8fed77ed0))
- **tituskirch-skills-setup:** audit configurable decisions (#705, [632654d](https://github.com/tituskirch/skills/commit/632654d6d2e4bad39cf7020cfa5cb7a9606f5faa))
- **implement-issue-queue:** reduce idle Herdr polling (#696, [691ab3f](https://github.com/tituskirch/skills/commit/691ab3fcdac62358420139280cc0431972668aa5))
- **release:** consult Bumpthis for managed release evidence (#682, [1a93d8f](https://github.com/tituskirch/skills/commit/1a93d8fa9ede9943cc5ab37f68886d9a1462b694))
- **atomic-commit:** report Bumpthis commit impact (#686, [8f34eeb](https://github.com/tituskirch/skills/commit/8f34eeb2a311bd4752dc627cbff9af8e889f2d69))
- **tituskirch-skills-setup:** install and diagnose skill dependencies (#701, [1bd3da2](https://github.com/tituskirch/skills/commit/1bd3da224fcaf8784231cbb16d1ba6a33ddb1744))
- **tituskirch-skills-setup:** separate tracker and feedback choices (#700, [f554f94](https://github.com/tituskirch/skills/commit/f554f9483124779947bdc9ff5703425f5c24a3a7))
- **skills:** use Forgemap to locate repository checkouts (#690, [6570e81](https://github.com/tituskirch/skills/commit/6570e818b0e01b3ff15b9121560e856bbfd388b7))
- **optimize-ci:** delegate CI product setup and upgrades (#681, [4e93862](https://github.com/tituskirch/skills/commit/4e938622ba5bef2504b18612eec45e63634edd54))
- **implement-issue:** use equivalent CI to verify pull requests (#710, [53dbc3d](https://github.com/tituskirch/skills/commit/53dbc3d4b6281def99b51c2e61f3f57ad15fde9d))
- **write-docs:** evaluate the native merge queue for dev (#716, [00a070a](https://github.com/tituskirch/skills/commit/00a070ad2f475b0caafa9069cb345385c0894809))
- **create-verification-skill:** capture validated project journeys (#718, [16e4364](https://github.com/tituskirch/skills/commit/16e43643bc55b013cdfe01fd28aae781f684e6b3))
- **maintain-repo:** use installed product skills for scoped maintenance (#683, [a85e141](https://github.com/tituskirch/skills/commit/a85e141921f75d7568aac6dcd2baf586c7f4b905))
- **skills:** infer commit scopes and title conventions (#698, [6d4d84a](https://github.com/tituskirch/skills/commit/6d4d84a153d3c929fb5df366ef796c47ac01f4fa))
- **skills:** derive the aggregate size budget (#717, [93f4137](https://github.com/tituskirch/skills/commit/93f41371accdda0621ea9775367059dd8f632861))
- **merge-deps:** share the project verification gate (#695, [c01ddb0](https://github.com/tituskirch/skills/commit/c01ddb059768494277115830ee204b86f553e017))
- **implement-issue-queue:** refill parallel slots as workers finish (#728, [d2bf3e4](https://github.com/tituskirch/skills/commit/d2bf3e40e03602e3ba606de6a6d280601304b806))
- **maintain-verification-skill:** audit journey drift (#727, [83fd4fb](https://github.com/tituskirch/skills/commit/83fd4fba0325fe925dceec01a4d0491ca5f1ae14))
- **pull-request:** create and extend native GitHub stacks (#724, [25e9571](https://github.com/tituskirch/skills/commit/25e95713203fd1d7c4966a7ea8bd0e29a0ef677a))
- **skills:** compare shared config and standalone distributions (#720, [88bead9](https://github.com/tituskirch/skills/commit/88bead91e6ce9451a1534519da0763e8e9b09cde))
- **tituskirch-skills-setup:** allow global config defaults (#722, [d9f4de4](https://github.com/tituskirch/skills/commit/d9f4de4e51d0fb47191936cd74e56cefe0884da3))
- **skills:** separate repository records from preferences (#707, [7250ca5](https://github.com/tituskirch/skills/commit/7250ca57518b0ca0b0ef9e1d36a2fc626f3d85b6))
- **skills:** assess proposed instruction removals (#725, [bef842d](https://github.com/tituskirch/skills/commit/bef842d8eee61f656a108599db189b42e6a701e4))
- **implement-issue:** exercise fresh-worker recovery offline (#697, [fc29111](https://github.com/tituskirch/skills/commit/fc29111e8e529d39e3fbb386da95deba38d4c366))
- **implement-issue:** support dependent GitHub PR stacks (#731, [85740d9](https://github.com/tituskirch/skills/commit/85740d9e4c381e492215bd92db6fc100573ea0b9))
- **skills:** preserve the requested stopping point (#709, [e27c300](https://github.com/tituskirch/skills/commit/e27c3000942dde9eb4c1fb75ad7863f095d2172f))
- **skills:** infer the published documentation URL (#734, [4deafc4](https://github.com/tituskirch/skills/commit/4deafc4ecc4ddc75d5cf9ea748f0ab3c9be7ab8f))
- **review-issue:** submit authorized PRs to the GitHub merge queue (#736, [63d22e9](https://github.com/tituskirch/skills/commit/63d22e92738fcce3d2f78bc7110f1c4ddae3cb38))
- **tituskirch-skills-setup:** offer relevant product skills (#735, [d3e7b2c](https://github.com/tituskirch/skills/commit/d3e7b2cd2eb17483549000882928239634f08326))
- **implement-issue:** use fixed optional integrations (#738, [09697e0](https://github.com/tituskirch/skills/commit/09697e0144951760aa3291497c7a238b4c71a72c))
- **implement-issue:** enforce per-issue effort limits (#741, [ce0b402](https://github.com/tituskirch/skills/commit/ce0b402d150da9cffd1f1762458bc41106f728df))
- **skills:** select worker models by role (#737, [33551b4](https://github.com/tituskirch/skills/commit/33551b4d9ed0d68bf2a94edde550a77f94ec1a3e))
- **ci:** size local verification for pull requests (#726, [f1a50de](https://github.com/tituskirch/skills/commit/f1a50de4ddd07f074afb2030aa6654a805028017))
- **ci:** enforce dev merge-group checks (#767, [42de460](https://github.com/tituskirch/skills/commit/42de460db48b34e1fc60f6829cdddeab3dde2b27))
- **skills:** enforce installed payload size budgets (#768, [b47e145](https://github.com/tituskirch/skills/commit/b47e145699a25624626c50d5a969eeaab6498994))
- **decide:** reuse confirmed decisions across work loops (#778, [8ead2fd](https://github.com/tituskirch/skills/commit/8ead2fd1ca24c5fc3160e7a3ad373b74400f38dd))
- **supervise-repo:** coordinate concurrent work queues (#773, [2d70350](https://github.com/tituskirch/skills/commit/2d7035037662f82253da5eb8b6955815c6c531ee))
- **release:** classify CI failures before retrying (#780, [e7eb197](https://github.com/tituskirch/skills/commit/e7eb197ac7f0fcf7e27d65615e5d5a4af9e67b71))
- **refine-issue:** write implementation-ready plans (#770, [984b8c6](https://github.com/tituskirch/skills/commit/984b8c657cc292f38407397e56f403f06f9f0e44))
- **implement-issue:** implement approved plans against the actual base (#785, [5c1cb1c](https://github.com/tituskirch/skills/commit/5c1cb1c8ed650cd71c2f9c02ce382a16489c3a0c))
- **issue:** propose splits by verifiable outcome (#774, [e788922](https://github.com/tituskirch/skills/commit/e7889221fba533802f6230b202b9103c5965bbdf))
- **refine-issue:** reconcile related child plans (#787, [cfc381c](https://github.com/tituskirch/skills/commit/cfc381c462e151b2c80977dd10ac8a65635945aa))
- **review-issue:** assess the approved outcome (#789, [96d63b1](https://github.com/tituskirch/skills/commit/96d63b1a49b9781cd46d8518ed6d25d45ab151c7))
- **supervise-repo:** scope protected dev delivery to explicit requests (#775, [abbbf01](https://github.com/tituskirch/skills/commit/abbbf012687419d78a3763209e6ec3012348baae))
- **review-issue:** continue reviews on verified progress (#771, [d9f562a](https://github.com/tituskirch/skills/commit/d9f562a9ff5fd70d15c98cac905548511b1ab666))
- **tituskirch-skills-setup:** detect stale installations offline (#791, [f20cb50](https://github.com/tituskirch/skills/commit/f20cb50b624493fb92e2595e0b512a31b4e64a15))
- **implement-issue:** control full local gate pressure (#772, [282384f](https://github.com/tituskirch/skills/commit/282384f22b9d9b3a63f5194134fe160e5d4cf5f4))
- **implement-issue-queue:** continue bounded backlogs in one drain (#776, [935e731](https://github.com/tituskirch/skills/commit/935e731a19dd33e953429395eb2afbff9d086deb))
- **implement-issue-queue:** adapt parallel worker admission (#793, [a2ff7a7](https://github.com/tituskirch/skills/commit/a2ff7a7f22e28177526aff05d777c5207f8ab95a))
- **implement-issue:** regenerate derived files during conflict repair (#779, [12e9e86](https://github.com/tituskirch/skills/commit/12e9e863d23f9dc666be33cdc17736191a28b9a7))
- **ci:** use a private compile cache for local test runs (#795, [f7a1556](https://github.com/tituskirch/skills/commit/f7a155603f37068ea2f9c8196e4384ff0306dbc4))
- **refine-issue-queue:** preflight worker context and write grants (#797, [334fc16](https://github.com/tituskirch/skills/commit/334fc16995c2ea730eaf79af9d50be9044805641))
- **tituskirch-skills-setup:** recognize the released Duxt skill (#802, [887e65e](https://github.com/tituskirch/skills/commit/887e65eaea227cf88b7654c2a87fbd1107626cc7))
- **decide:** keep independent work moving while awaiting answers (#801, [2c8a763](https://github.com/tituskirch/skills/commit/2c8a763128599b74482bf857bddd9b63d5c1136f))
- **write-docs:** bind Duxt guidance to the consuming release (#805, [72860b6](https://github.com/tituskirch/skills/commit/72860b623df357b8a3a557f44fdff9bd1f5f6053))
- **supervise-repo:** resume review after implementation handoffs (#769, [27f9622](https://github.com/tituskirch/skills/commit/27f962230a03fbef1a71c0617b3925562309ca9e)) [#745](https://github.com/tituskirch/skills/issues/745)
- **write-docs:** ground edited prose in project evidence (#803, [5b0b5f9](https://github.com/tituskirch/skills/commit/5b0b5f9e2a9b4d199e81fb19d9e4f8f22f7fdc2a)) [#602](https://github.com/tituskirch/skills/issues/602)
- **skills:** stage the shared guidance distribution (#786, [b2079ad](https://github.com/tituskirch/skills/commit/b2079ad2b740922e35d473985ed13fce1752bd23)) [#587](https://github.com/tituskirch/skills/issues/587)
- **implement-issue:** share tracker lifecycle mappings (#808, [aa17b2b](https://github.com/tituskirch/skills/commit/aa17b2b174d3c2f2781d399a1e6be96cda1a68a0)) [#653](https://github.com/tituskirch/skills/issues/653)
- **write-docs:** use Duxt for documentation sites (#807, [351ecac](https://github.com/tituskirch/skills/commit/351ecacd16c8d22d6e626f290bdf2aba105e7661)) [#643](https://github.com/tituskirch/skills/issues/643)
- **triage-security:** report existing GitHub alerts during upkeep (#824, [9265538](https://github.com/tituskirch/skills/commit/926553879a4dae7534ff93f3e0a990b971bd2466)) [#817](https://github.com/tituskirch/skills/issues/817)
- **implement-issue:** reuse verified delegation across a task (#835, [9bf9baa](https://github.com/tituskirch/skills/commit/9bf9baaa7716c10ab9fe729556e8c28ebcfa6cb0)) [#829](https://github.com/tituskirch/skills/issues/829)
- **implement-issue:** integrate parallel work before review and report delivery delays (#837, [447fe1f](https://github.com/tituskirch/skills/commit/447fe1ffb2a7fe6a13080123af663cb0d2b3bd5f)) [#830](https://github.com/tituskirch/skills/issues/830)
- **skills:** keep project settings and local issues outside the checkout (#836, [1a59a12](https://github.com/tituskirch/skills/commit/1a59a12f0a8b4675e95ad6d54c070ef6cff2c22d)) [#826](https://github.com/tituskirch/skills/issues/826)
- **supervise-workspace:** coordinate one confirmed run across repositories (#840, [ba56723](https://github.com/tituskirch/skills/commit/ba56723850174ab531b9577f1be1b8483bec906c)) [#828](https://github.com/tituskirch/skills/issues/828)

## Bug Fixes

- **skills:** recover complete results from short worker reads (#631, [7986372](https://github.com/tituskirch/skills/commit/79863724de1e962c01afbdf0b6572a1435408ea1))
- **ci:** skip the release-line build for docs-only pull requests (#721, [99b57ba](https://github.com/tituskirch/skills/commit/99b57ba97c3b08f8799b24d68e7a41dad0ba2694))
- **ci:** use the tested merge parent for the skill size baseline (#730, [3b7f0a5](https://github.com/tituskirch/skills/commit/3b7f0a5f8c53e32e90dda2ba719550a70a61203b))
- **review-issue:** bind CI progress to the reviewed revision (#788, [57aaee3](https://github.com/tituskirch/skills/commit/57aaee3f02ae81f82ebc74a339c452752b0ba3a6))
- **implement-issue-queue:** scope waits to the occupied resource (#792, [f9c1ebe](https://github.com/tituskirch/skills/commit/f9c1ebebf64408ff287426357ff873cad163eee7))
- **tituskirch-skills-setup:** check root inventories early (#794, [a706090](https://github.com/tituskirch/skills/commit/a706090515e238d1394d2ff0bc02bea5ebb433cc))
- **release:** reconcile promotion readiness evidence (#796, [d2176f7](https://github.com/tituskirch/skills/commit/d2176f79708c1ef4e516cfe24b58e2a1e707f883))
- **supervise-repo:** isolate denied actions and integrate delivery checks (#777, [387162d](https://github.com/tituskirch/skills/commit/387162d084a2b6b63fe11cae7fa2f3744450c41e))
- **supervise-repo:** honor the configured launcher on every start (#819, [1077822](https://github.com/tituskirch/skills/commit/10778223e2e706804c659b1c30be3de12c7bb9bb)) [#813](https://github.com/tituskirch/skills/issues/813)
- **deps:** update site dependencies and pass test paths as arguments (#820, [a558a66](https://github.com/tituskirch/skills/commit/a558a669d16a08cf232f3d753f978933d9c68588)) [#816](https://github.com/tituskirch/skills/issues/816)
- **implement-issue:** verify GitHub linkage before review (#821, [b891580](https://github.com/tituskirch/skills/commit/b891580f3688ccc33b0acf7bbda365c9c102b6e3)) [#814](https://github.com/tituskirch/skills/issues/814)
- **implement-issue:** verify Herdr parents across worker launches (#827, [6ea9673](https://github.com/tituskirch/skills/commit/6ea9673aac13d58bc38cc08673fbc0a89171e964)) [#825](https://github.com/tituskirch/skills/issues/825)
- **skills:** explicitly deny OpenCode queue task delegation (#833, [121b256](https://github.com/tituskirch/skills/commit/121b2569fc157f67b5fd11460350f7a7da8a24d0)) [#823](https://github.com/tituskirch/skills/issues/823)
- **skills:** bind GitHub operations to the verified gh account (#834, [6511689](https://github.com/tituskirch/skills/commit/6511689f300cced7ca49cd40d37b66d8d83c0b00)) [#831](https://github.com/tituskirch/skills/issues/831)
- **supervise-workspace:** continue authorized work after a blocked launch (#844, [4f6ccd6](https://github.com/tituskirch/skills/commit/4f6ccd68678bb0479a6bc7d06ba47d890fa49111))
- **skills:** verify promotions across installation formats (#635, [e5623c2](https://github.com/tituskirch/skills/commit/e5623c250d25a726ca5d153ec4c9ccfe20b1f5b6))

## Performance

- **ci:** cut feedback time with sharded tests (#706, [66ee97f](https://github.com/tituskirch/skills/commit/66ee97f6ce9de2856acaea925a952eae8905dee3))
- **ci:** target local checks for work guidance and documentation (#806, [fa32a5a](https://github.com/tituskirch/skills/commit/fa32a5a0912dc4edf8889b3e3e284fea7858f4b6))
- **ci:** make the gate take seconds and move the rest behind the merge (#811, [5956c55](https://github.com/tituskirch/skills/commit/5956c55627d6c1cb96b177a03a804f1dd5b9842c))

## [0.44.0](https://github.com/TitusKirch/skills/compare/v0.43.0...v0.44.0) (2026-12-19)


### Features

* **explain-why:** add decision history skill ([#551](https://github.com/TitusKirch/skills/issues/551)) ([ce40558](https://github.com/TitusKirch/skills/commit/ce405581ef656a2cad720d52f3becd25c04776b7))
* **implement-issue:** adapt execution to verification evidence ([#540](https://github.com/TitusKirch/skills/issues/540)) ([5c7793b](https://github.com/TitusKirch/skills/commit/5c7793b7611c6cf0964f1ef4ea8af54cad78e3c4))
* **implement-issue:** bind verification evidence to the final tree ([#552](https://github.com/TitusKirch/skills/issues/552)) ([05c67fa](https://github.com/TitusKirch/skills/commit/05c67fa7e8170e6d0c92da2cfbe4724b17c1fc58))
* **implement-issue:** check workarounds for in-scope fixes ([#545](https://github.com/TitusKirch/skills/issues/545)) ([71206d5](https://github.com/TitusKirch/skills/commit/71206d556e1fa7c4e5142bf605f9275ec593ac10))
* **optimize-ci:** add measured CI optimization skill ([#544](https://github.com/TitusKirch/skills/issues/544)) ([bf7e836](https://github.com/TitusKirch/skills/commit/bf7e83661d87de0089353e78c3cfbeff3ff20fbf))
* **optimize:** add evidence-driven optimization skill ([#539](https://github.com/TitusKirch/skills/issues/539)) ([9d5ce18](https://github.com/TitusKirch/skills/commit/9d5ce187bc0082ce34a00967db02274caa2ae11a))
* **prevent-regressions:** add recurring mistake safeguards skill ([#548](https://github.com/TitusKirch/skills/issues/548)) ([41ae6a5](https://github.com/TitusKirch/skills/commit/41ae6a5326ff5d7802d134b5eefc99afa22a3f6f))
* **prune-comments:** audit internal constraints in comments ([#542](https://github.com/TitusKirch/skills/issues/542)) ([857dd3c](https://github.com/TitusKirch/skills/commit/857dd3c7a9b4ec9d4cd067c198ed78b6ae967fba))
* **refine-issue:** clarify intended outcomes before decisions ([#549](https://github.com/TitusKirch/skills/issues/549)) ([80d738f](https://github.com/TitusKirch/skills/commit/80d738fa65ce564e5cbf6ba04422a68186630080))
* **refine-issue:** compare consequential planning alternatives ([#538](https://github.com/TitusKirch/skills/issues/538)) ([4526f24](https://github.com/TitusKirch/skills/commit/4526f2438f986dd659eef6e837696a248c53faef))
* **report-loop:** quantify review rework ([#555](https://github.com/TitusKirch/skills/issues/555)) ([a44d23e](https://github.com/TitusKirch/skills/commit/a44d23e248cf1c84b614c0b76bc2be99de71fa3e))
* **report-skill-friction:** recommend concrete prevention ([#553](https://github.com/TitusKirch/skills/issues/553)) ([af098d9](https://github.com/TitusKirch/skills/commit/af098d95b6bc2c047d7782b2e20d8ea1be35f5e7))
* **review-issue:** verify suspected regressions against supported use ([#554](https://github.com/TitusKirch/skills/issues/554)) ([ad3ce3a](https://github.com/TitusKirch/skills/commit/ad3ce3ae2cfca6f7a08299ff280fbfbb5c8c78ed))
* **skills:** compare instruction variants with blinded grading ([#557](https://github.com/TitusKirch/skills/issues/557)) ([bb738e8](https://github.com/TitusKirch/skills/commit/bb738e84bfc6b49533e36e96f5b421cdb2a6f50c))
* **solve-problem:** add skill ([#543](https://github.com/TitusKirch/skills/issues/543)) ([991f401](https://github.com/TitusKirch/skills/commit/991f401e36cc6c4c29f54f9b93b70b9597b17a6f))
* **supervise-repo:** report confirmed queue outcomes ([#556](https://github.com/TitusKirch/skills/issues/556)) ([43998b6](https://github.com/TitusKirch/skills/commit/43998b6d8c4b858b4a19ef1765a0095c369992ff))
* **verify-behavior:** add skill ([#547](https://github.com/TitusKirch/skills/issues/547)) ([69a8f75](https://github.com/TitusKirch/skills/commit/69a8f75281a61097c518d452e3d80430d79ea436))
* **write-agent-instructions:** assess enforcement before cutting rules ([#550](https://github.com/TitusKirch/skills/issues/550)) ([7deb733](https://github.com/TitusKirch/skills/commit/7deb7337f5a1ae1e8da03b45f46eb395ba7d8ef7))
* **write-agent-instructions:** derive comment policy from repo evidence ([#546](https://github.com/TitusKirch/skills/issues/546)) ([939b92c](https://github.com/TitusKirch/skills/commit/939b92cf82bdd185228c529d65ef6626091641db))


### Bug Fixes

* **skills:** keep worklock acquisition exclusive with uutils mkdir ([003802b](https://github.com/TitusKirch/skills/commit/003802b5018fcda7db2509d4e5074313569c3d71))

## [0.43.0](https://github.com/TitusKirch/skills/compare/v0.42.1...v0.43.0) (2026-12-17)


### Features

* **release:** support managed bumpthis releases ([#507](https://github.com/TitusKirch/skills/issues/507)) ([853fcd8](https://github.com/TitusKirch/skills/commit/853fcd8aff525d3bb5221a1086e80da89973eb7d))
* **write-docs:** document every skill and title skill pages by name ([#510](https://github.com/TitusKirch/skills/issues/510)) ([16efec9](https://github.com/TitusKirch/skills/commit/16efec9948f0a2c94039484f8e17e6e09d5a24af))
* **write-docs:** label the licence stat license and give every stat an icon ([#511](https://github.com/TitusKirch/skills/issues/511)) ([a0e0379](https://github.com/TitusKirch/skills/commit/a0e03798512ad8d84b7b891f0708aca75e2d946c))
* **write-docs:** qualify hero stats and use verified licences ([#506](https://github.com/TitusKirch/skills/issues/506)) ([a950826](https://github.com/TitusKirch/skills/commit/a9508269a2712ea50417763423174df5706f5457))

## [0.42.1](https://github.com/TitusKirch/skills/compare/v0.42.0...v0.42.1) (2026-12-16)


### Bug Fixes

* **refine-issue-queue:** report finished lock owners ([#501](https://github.com/TitusKirch/skills/issues/501)) ([4021214](https://github.com/TitusKirch/skills/commit/402121438ca1a2c6893ddd42e613db8316fcf897))

## [0.42.0](https://github.com/TitusKirch/skills/compare/v0.41.0...v0.42.0) (2026-12-15)


### Features

* **write-docs:** require three verified duxt hero stats ([#496](https://github.com/TitusKirch/skills/issues/496)) ([adda12b](https://github.com/TitusKirch/skills/commit/adda12b2ec5b3c29413b38028e7872ce6ba897e9))


### Bug Fixes

* **review-issue:** allow GitHub late-CI assignee skew ([#497](https://github.com/TitusKirch/skills/issues/497)) ([ccb06fb](https://github.com/TitusKirch/skills/commit/ccb06fbb4d7ac3fcd71052c5ca8870c63b31a7f5))

## [0.41.0](https://github.com/TitusKirch/skills/compare/v0.40.0...v0.41.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* **implement-issue:** remove queue-branch mode ([#492](https://github.com/TitusKirch/skills/issues/492))

### Features

* **implement-issue:** remove queue-branch mode ([#492](https://github.com/TitusKirch/skills/issues/492)) ([3f1e0b2](https://github.com/TitusKirch/skills/commit/3f1e0b20a19e8ac818558c3f65a5e584aefb345e))


### Bug Fixes

* **implement-issue:** measure worker silence from scrollback ([#485](https://github.com/TitusKirch/skills/issues/485)) ([bc87c2e](https://github.com/TitusKirch/skills/commit/bc87c2e2d36b20de12391135a69893eab20cc537))
* **implement-issue:** preserve worker results and scrollback ([#490](https://github.com/TitusKirch/skills/issues/490)) ([fa01174](https://github.com/TitusKirch/skills/commit/fa0117421c7bfc7cb6f861a1e901c3c1c64ecae8))
* **refine-issue:** validate pending writes in unit results ([#484](https://github.com/TitusKirch/skills/issues/484)) ([2746737](https://github.com/TitusKirch/skills/commit/274673717d8c635a4296b56bbca1cb6150c9e5b6))
* **review-issue:** recognize GitLab late CI lease cleanup ([#483](https://github.com/TitusKirch/skills/issues/483)) ([2b67684](https://github.com/TitusKirch/skills/commit/2b6768429caee71ba4c3d83da2f8e761b6c9dd01))
* **skills:** close review-issue and refine-issue hints ([#489](https://github.com/TitusKirch/skills/issues/489)) ([f35f247](https://github.com/TitusKirch/skills/commit/f35f247097be007a4938685e536b46419dac7920))

## [0.40.0](https://github.com/TitusKirch/skills/compare/v0.39.0...v0.40.0) (2026-12-15)


### Features

* **build-brand:** size wordmarks by the font's line box ([1323b5d](https://github.com/TitusKirch/skills/commit/1323b5d3b83a3630bb1caa708ccfcd73d9cdbbd3))
* **configure-tituskirch-skills:** allow repo-local verifyRefs ([#467](https://github.com/TitusKirch/skills/issues/467)) ([ce944b1](https://github.com/TitusKirch/skills/commit/ce944b1e1c3f820e889bd14c243c8bdacccb193a))
* **design-brand:** add brand exploration skill ([#468](https://github.com/TitusKirch/skills/issues/468)) ([b5b04b0](https://github.com/TitusKirch/skills/commit/b5b04b0636f8adf17b30cb07bc81a2fb7f005ba8))
* **refine-issue:** hand off worker paths and pending writes ([#476](https://github.com/TitusKirch/skills/issues/476)) ([209e772](https://github.com/TitusKirch/skills/commit/209e7729b1f83285dd5a8c067988b2e2d2c6fbff))
* **review-issue-queue:** collect unit results from hc workers ([#477](https://github.com/TitusKirch/skills/issues/477)) ([db7f717](https://github.com/TitusKirch/skills/commit/db7f71706b9a93ef81d22043359d4d215f32c298))
* **write-docs:** document agent installs by client ([#475](https://github.com/TitusKirch/skills/issues/475)) ([bf08a2a](https://github.com/TitusKirch/skills/commit/bf08a2a8d1979c1450aecf48f4aeea0d3390a872))


### Bug Fixes

* **review-issue:** clear owned assignees when leases end ([#478](https://github.com/TitusKirch/skills/issues/478)) ([2ad3028](https://github.com/TitusKirch/skills/commit/2ad3028600a7609eeef963b52f9edddba91e4eb1))
* **review-issue:** emit version 2 unit results ([#474](https://github.com/TitusKirch/skills/issues/474)) ([2848f98](https://github.com/TitusKirch/skills/commit/2848f98abeed345bbf70ec60bd6a5350da328ddb))

## [0.39.0](https://github.com/TitusKirch/skills/compare/v0.38.0...v0.39.0) (2026-12-14)


### Features

* **build-brand:** add skill and move brand.py out of write-docs ([#461](https://github.com/TitusKirch/skills/issues/461)) ([d1a18a4](https://github.com/TitusKirch/skills/commit/d1a18a448989c1a3ee500840c1e96f5966eee613))

## [0.38.0](https://github.com/TitusKirch/skills/compare/v0.37.1...v0.38.0) (2026-12-14)


### Features

* **docs:** expand the skills landing page ([#449](https://github.com/TitusKirch/skills/issues/449)) ([8b45043](https://github.com/TitusKirch/skills/commit/8b45043ebe73a37d943ccec90ddb0ede2ecfab39))
* **docs:** polish the skills landing page ([#452](https://github.com/TitusKirch/skills/issues/452)) ([26b6e21](https://github.com/TitusKirch/skills/commit/26b6e21c06d4f2780c39f361e15cf13639837fe6))
* **docs:** show a skill install in the landing hero ([#455](https://github.com/TitusKirch/skills/issues/455)) ([fc5c0e1](https://github.com/TitusKirch/skills/commit/fc5c0e11ca7e43cc4c4a59e17fe1963c42332083))
* **write-docs:** color favicon characters with faviconSegments ([#447](https://github.com/TitusKirch/skills/issues/447)) ([64ab1e2](https://github.com/TitusKirch/skills/commit/64ab1e2b042bc355bba1d92334544b5142a1b184))
* **write-docs:** define duxt homepage rules ([#448](https://github.com/TitusKirch/skills/issues/448)) ([45fd1b0](https://github.com/TitusKirch/skills/commit/45fd1b09bbc23f582d84effefa3996f03d9ecea2))
* **write-docs:** generate wordmarks from a mark and real font outlines ([#445](https://github.com/TitusKirch/skills/issues/445)) ([d9ded67](https://github.com/TitusKirch/skills/commit/d9ded67f2e47ad549d78d8a2d5fd92cc500c1957))
* **write-docs:** never set duxt.since.hideOlder ([#458](https://github.com/TitusKirch/skills/issues/458)) ([e659713](https://github.com/TitusKirch/skills/commit/e659713136f1db9708f41bd9c14d53872d7d9abd))
* **write-docs:** refine duxt demos and feature grids ([#454](https://github.com/TitusKirch/skills/issues/454)) ([5c080ee](https://github.com/TitusKirch/skills/commit/5c080eeae5a9384240683806aa0df48ab261089f))
* **write-docs:** refine duxt homepage layout rules ([#451](https://github.com/TitusKirch/skills/issues/451)) ([958df82](https://github.com/TitusKirch/skills/commit/958df8261b1d07c8e292dc92fdb599e8a672c4c2))


### Bug Fixes

* **docs:** drop the since hideOlder override ([#457](https://github.com/TitusKirch/skills/issues/457)) ([68d477e](https://github.com/TitusKirch/skills/commit/68d477e01340b234a1660a9a2e7cbf5ec6fd4257))
* **docs:** update duxt to 0.23.0 ([#450](https://github.com/TitusKirch/skills/issues/450)) ([dd3cc4c](https://github.com/TitusKirch/skills/commit/dd3cc4cc0d5d8757da3c125bc01aadea9388f71d))
* **docs:** update duxt to 0.24.0 ([#453](https://github.com/TitusKirch/skills/issues/453)) ([d254eb9](https://github.com/TitusKirch/skills/commit/d254eb98a8296164648b898e9d4b152119214943))
* **docs:** update duxt to 0.24.1 ([#456](https://github.com/TitusKirch/skills/issues/456)) ([52ed3e5](https://github.com/TitusKirch/skills/commit/52ed3e56d92ba7e5a25aa46c46dc2c859706f660))
* **docs:** update duxt to 0.25.0 ([#459](https://github.com/TitusKirch/skills/issues/459)) ([336ed53](https://github.com/TitusKirch/skills/commit/336ed53d56dd6d036c2780b1cb5ca510e758f308))

## [0.37.1](https://github.com/TitusKirch/skills/compare/v0.37.0...v0.37.1) (2026-12-13)


### Bug Fixes

* **docs:** update duxt to 0.22.1 ([#442](https://github.com/TitusKirch/skills/issues/442)) ([3785c91](https://github.com/TitusKirch/skills/commit/3785c914be6c93d39204b7417e530d0bf176520c))

## [0.37.0](https://github.com/TitusKirch/skills/compare/v0.36.2...v0.37.0) (2026-12-12)


### Features

* **docs:** brand and version the documentation site ([#440](https://github.com/TitusKirch/skills/issues/440)) ([376f34b](https://github.com/TitusKirch/skills/commit/376f34bf8e3597519c91f8225bd36a55f0f83cd7))
* **write-docs:** cover duxt comparison, badges and release lines ([#438](https://github.com/TitusKirch/skills/issues/438)) ([71dfcc6](https://github.com/TitusKirch/skills/commit/71dfcc6378736f9ae0273d710856fb1d12c5e36c))


### Bug Fixes

* name gpt-6.3-astra in the model examples ([801a2b0](https://github.com/TitusKirch/skills/commit/801a2b0e2fe15ee721616ab43c3bb9983abe8cd8))
* name gpt-6.3-astra in the model examples ([#436](https://github.com/TitusKirch/skills/issues/436)) ([e6d9018](https://github.com/TitusKirch/skills/commit/e6d90183b465bdba4168e9f3fea450be2521b36b))

## [0.36.2](https://github.com/TitusKirch/skills/compare/v0.36.1...v0.36.2) (2026-12-12)


### Bug Fixes

* **docs:** update duxt to 0.21.0 ([52dc250](https://github.com/TitusKirch/skills/commit/52dc250974a3395a5a7b741126c9a96634c7c022))
* **docs:** update duxt to 0.21.0 ([#434](https://github.com/TitusKirch/skills/issues/434)) ([0c8dd58](https://github.com/TitusKirch/skills/commit/0c8dd583c65c1f4d6b335fb369f9261a0e375163))
* **write-docs:** explain every partial comparison mark ([90359fc](https://github.com/TitusKirch/skills/commit/90359fca9fa76f965a0903bdf6d26e8ac927cd38))

## [0.36.1](https://github.com/TitusKirch/skills/compare/v0.36.0...v0.36.1) (2026-12-12)


### Bug Fixes

* **write-docs:** keep comparison cells to their marks ([db32f31](https://github.com/TitusKirch/skills/commit/db32f31b10dd96820ccfb148c8c8d210891e9f9c))
* **write-docs:** keep comparison cells to their marks ([#430](https://github.com/TitusKirch/skills/issues/430)) ([221da26](https://github.com/TitusKirch/skills/commit/221da26e2ec2e3f80d90900042fed1d9dbe62336))

## [0.36.0](https://github.com/TitusKirch/skills/compare/v0.35.0...v0.36.0) (2026-12-11)


### Features

* **docs:** open sections at their first page ([408ad30](https://github.com/TitusKirch/skills/commit/408ad30822e24c5b53bfb7170cb2a3c2728ed6c6))
* **docs:** open sections at their first page ([#428](https://github.com/TitusKirch/skills/issues/428)) ([59579ee](https://github.com/TitusKirch/skills/commit/59579ee5fdfe9af18b5160b568345124173daf4e))
* **docs:** publish upcoming documentation on main pushes ([ff80ef2](https://github.com/TitusKirch/skills/commit/ff80ef2d451989ee613042137f89de4b399007d3))
* **docs:** publish upcoming documentation on main pushes ([#425](https://github.com/TitusKirch/skills/issues/425)) ([560ac28](https://github.com/TitusKirch/skills/commit/560ac281e2056ab3481ba587417aca9a07f3a3a5))
* **write-docs:** redirect a duxt section to its first page instead of an overview ([cc61fc2](https://github.com/TitusKirch/skills/commit/cc61fc2f0f485725cf2dd730ebf989e9a6af3867))
* **write-docs:** redirect a duxt section to its first page instead of an overview ([#426](https://github.com/TitusKirch/skills/issues/426)) ([fcf0661](https://github.com/TitusKirch/skills/commit/fcf06617cc83484fdbcf3c4f1633df68f20c181f))
* **write-docs:** section comparison pages, two landing actions and upcoming docs ([5f9dc4d](https://github.com/TitusKirch/skills/commit/5f9dc4d1ed9939ee8298460864460d3a7ba4b239))
* **write-docs:** section comparison pages, two landing actions and upcoming docs ([#423](https://github.com/TitusKirch/skills/issues/423)) ([fe3f410](https://github.com/TitusKirch/skills/commit/fe3f410edcdd4914062d1158459dc5b1bccccd05))


### Bug Fixes

* **write-docs:** keep comparison notes focused ([588a0d4](https://github.com/TitusKirch/skills/commit/588a0d4ac40f4a3c1b92ff212c7e4af1f15c07e7))

## [0.35.0](https://github.com/TitusKirch/skills/compare/v0.34.0...v0.35.0) (2026-12-11)


### Features

* **docs:** add a contributing section, decisions, wordmark and duxt 0.18 ([#419](https://github.com/TitusKirch/skills/issues/419)) ([6102fd8](https://github.com/TitusKirch/skills/commit/6102fd80b18113160635e387b7d9c2aeea32443b))
* **write-docs:** complete comparisons and align the duxt site config ([#418](https://github.com/TitusKirch/skills/issues/418)) ([c82acc6](https://github.com/TitusKirch/skills/commit/c82acc686caf7a9176bc0f8149914f3c2e3b6363))
* **write-docs:** document brand assets on a branding page and in the README ([#421](https://github.com/TitusKirch/skills/issues/421)) ([196607e](https://github.com/TitusKirch/skills/commit/196607ed96a5b8820a6d312ff1e28ff282638c98))

## [0.34.0](https://github.com/TitusKirch/skills/compare/v0.33.0...v0.34.0) (2026-12-11)


### Features

* publish the docs at tituskirch-skills.duxt.page ([#415](https://github.com/TitusKirch/skills/issues/415)) ([d8d08cc](https://github.com/TitusKirch/skills/commit/d8d08cc15294fef212a66fec217c220884dfb094))

## [0.33.0](https://github.com/TitusKirch/skills/compare/v0.32.0...v0.33.0) (2026-12-11)


### Features

* **decide:** ask independent decisions in rounds of up to four ([6bac13d](https://github.com/TitusKirch/skills/commit/6bac13d42d95d167de35a185f13c92144d63a7f1))
* **implement-issue:** check a worker's folder trust before the drain lock ([#385](https://github.com/TitusKirch/skills/issues/385)) ([e4834a0](https://github.com/TitusKirch/skills/commit/e4834a096eac9667bc70254e680503b0e7516afb))
* **implement-issue:** close a queue worker's hc terminal once its result is confirmed ([#388](https://github.com/TitusKirch/skills/issues/388)) ([192d60d](https://github.com/TitusKirch/skills/commit/192d60d18d4dbaeff5845d5add5e89162e7d4508))
* **implement-issue:** start every hc worker as a child of its launcher ([#387](https://github.com/TitusKirch/skills/issues/387)) ([0f9839f](https://github.com/TitusKirch/skills/commit/0f9839f63a1ee3b59977e0fa4d53549d90a59578))
* **issue:** decide relations and order itself, report them at the end ([#384](https://github.com/TitusKirch/skills/issues/384)) ([1871b89](https://github.com/TitusKirch/skills/commit/1871b8901c7ba2872b0c617a2ce67c652036d043))
* **issue:** support holds on local issues ([#405](https://github.com/TitusKirch/skills/issues/405)) ([b46fa62](https://github.com/TitusKirch/skills/commit/b46fa62cda9510f4e6249bd3f50f5c75d63e9f19))
* **report-skill-friction:** add skill ([#392](https://github.com/TitusKirch/skills/issues/392)) ([1185607](https://github.com/TitusKirch/skills/commit/11856071d7988cad079880f7e327aa0c5e266810))
* **skills:** add an ai: hold label the work loops leave alone ([#391](https://github.com/TitusKirch/skills/issues/391)) ([905025e](https://github.com/TitusKirch/skills/commit/905025e46a62c7acf4537d79140565092be9d31d))
* **skills:** clean up completed loop worktrees ([#401](https://github.com/TitusKirch/skills/issues/401)) ([d978bc7](https://github.com/TitusKirch/skills/commit/d978bc725649b3feb2700af1d8d5f2da314d8e4d))
* **skills:** free a claim at once when a drain saw its worker end ([#390](https://github.com/TitusKirch/skills/issues/390)) ([42de6be](https://github.com/TitusKirch/skills/commit/42de6be4755520040908e8f4b17e4d3b2a49938a))
* **skills:** support local issue holds ([#399](https://github.com/TitusKirch/skills/issues/399)) ([1b26eff](https://github.com/TitusKirch/skills/commit/1b26effb8f5d54f69ab6c814977725b17319cf7a))
* **sync-manifest-links:** reconcile package metadata URLs ([#408](https://github.com/TitusKirch/skills/issues/408)) ([e4ace7a](https://github.com/TitusKirch/skills/commit/e4ace7a0b86a60928584d6e7da34b23661f8c792))
* **write-docs:** align docs, README and CONTRIBUTING across sibling repos ([#413](https://github.com/TitusKirch/skills/issues/413)) ([ae6a72a](https://github.com/TitusKirch/skills/commit/ae6a72a840dd1746c8a957cd2aacf53e785914a8))
* **write-docs:** follow duxt navigation and enforced docs rules ([#410](https://github.com/TitusKirch/skills/issues/410)) ([6390ac2](https://github.com/TitusKirch/skills/commit/6390ac2539466c5cfb39213a0e668b6bea46b604))
* **write-docs:** keep comparison pages that help choose a tool ([#411](https://github.com/TitusKirch/skills/issues/411)) ([37b73e0](https://github.com/TitusKirch/skills/commit/37b73e088165848cf51fe6e5ed42b56b301fa007))
* **write-docs:** keep docs sections flat ([#407](https://github.com/TitusKirch/skills/issues/407)) ([b405ca0](https://github.com/TitusKirch/skills/commit/b405ca0e2e57edb8455e82039efcfbe56fdb5baf))
* **write-docs:** organize package and CLI docs around features ([#397](https://github.com/TitusKirch/skills/issues/397)) ([4d45936](https://github.com/TitusKirch/skills/commit/4d4593661519b6930d1cf662c3f05eeb5aef8aa8))
* **write-docs:** stop requiring a checklist at the end of a how-to ([#386](https://github.com/TitusKirch/skills/issues/386)) ([36b30a0](https://github.com/TitusKirch/skills/commit/36b30a055cab0e1f48546c18b82c4024a05a4ce7))
* **write-docs:** use release-matched duxt components ([#406](https://github.com/TitusKirch/skills/issues/406)) ([fd5690a](https://github.com/TitusKirch/skills/commit/fd5690a43d78e02f6f85abd169859b5c6a46e126))
* **write-readme:** keep READMEs lean with hosted docs ([#396](https://github.com/TitusKirch/skills/issues/396)) ([17ec4bd](https://github.com/TitusKirch/skills/commit/17ec4bd68ccbfae07158491f7a0479b3bb302736))

## [0.32.0](https://github.com/TitusKirch/skills/compare/v0.31.0...v0.32.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* **skills:** a repo whose tracker has one of these labels gets its mechanic without setting the key. refine-issue-queue then takes only issues that carry "needs triage", the implement loop withholds an approved issue that also carries one of the first three, and the review loop leases with "ai: reviewing". Set the key under work.labels to false to keep it off.

### Features

* **configure-tituskirch-skills:** allow launcher and agents in the private config files ([a979d18](https://github.com/TitusKirch/skills/commit/a979d18836f81955eb71b18fb22ffcdda10a745f))
* **maintain-repo:** accept true as the default upkeep schedule ([81f9250](https://github.com/TitusKirch/skills/commit/81f925029d46663439762d48f72666b2aecd4486))
* **skills:** turn the triage, refinement and review lease labels on by default ([d5fb7bd](https://github.com/TitusKirch/skills/commit/d5fb7bdbdadb33bcffbf806309204906ffd5a5e3))

## [0.31.0](https://github.com/TitusKirch/skills/compare/v0.30.0...v0.31.0) (2026-12-08)


### ⚠ BREAKING CHANGES

* **skills:** write-gitignore is gone. Install its replacement with `npx skills add kirchDev/gitignore-sync` and call it as `/gitignore-sync`.
* **skills:** where a config file exists (`.tituskirch-skills.json`, its repo-local file or the global one), the skills need `jq` and stop without it. Install it with `winget install jqlang.jq` on Windows, `brew install jq` on macOS, or your distribution's `jq` package on Linux. Nothing changes without a config file.
* **skills:** six skills are renamed, and no skill ships under an old name:
* **skills:** an issue with an old default label is not selected until the label is renamed.
    #### Lifecycle label migration
    | Old label              | New label             | Old key           | New key          |
    | :--------------------- | :-------------------- | :---------------- | :--------------- |
    | `ai: ready`            | `ai: approved`        | `ready`           | `approved`       |
    | `ai: working`          | `ai: implementing`    | `working`         | `implementing`   |
    | `ai: review requested` | `ai: awaiting review` | `reviewRequested` | `awaitingReview` |
    | `ai: needs human`      | `ai: escalated`       | `needsHuman`      | `escalated`      |
    | `ai: done`             | `ai: accepted`        | `done`            | `accepted`       |
* **skills:** the lifecycle labels and their work.labels keys are renamed:
* **skills:** the lifecycle labels and their work.labels keys are renamed: ai: ready -> ai: approved (ready -> approved), ai: working -> ai: implementing (working -> implementing), ai: review requested -> ai: awaiting review (reviewRequested -> awaitingReview), ai: needs human -> ai: escalated (needsHuman -> escalated), ai: done -> ai: accepted (done -> accepted). A config still using an old key fails until the key is renamed; its value is kept. The skills do not rename tracker labels: an issue still carrying an old default label is no longer selected until the tracker label is renamed, or the old string is pinned under the new key. On the local tracker an issue file's state holds the key, so its value is renamed the same way. The unit result's outcome values follow the new keys. The Linear state map (work.linear.states) keeps its keys.

### Features

* **address-review:** add skill ([3ad416d](https://github.com/TitusKirch/skills/commit/3ad416d5f57509018d09128a097100bde22cdd3a)), closes [#334](https://github.com/TitusKirch/skills/issues/334)
* **decide:** ask nothing and write nothing when unattended ([72b1dca](https://github.com/TitusKirch/skills/commit/72b1dcaf3b99fce8e17f8dffba6196b7a65f6b4f)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **decide:** export open decisions as records and apply returned answers ([8b7f975](https://github.com/TitusKirch/skills/commit/8b7f9751f0cb058514a523b55943bab5fa3a9451)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **implement-issue:** move fixed procedures into scripts and shorten the text ([563354a](https://github.com/TitusKirch/skills/commit/563354a8b040f9d1957579d2f95ee9edb2fca328)), closes [#367](https://github.com/TitusKirch/skills/issues/367)
* **issue:** skip the grilling pass and the filing when unattended ([39a2da8](https://github.com/TitusKirch/skills/commit/39a2da8e79896411e85294f134cadf5aa884e067)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **maintain-repo:** read a declined schedule as no schedule ([9e12b27](https://github.com/TitusKirch/skills/commit/9e12b27cfdd41654353adc9ae751918a805dfbd9)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **maintain-repo:** remember when each step last ran and run only what is due ([6de1219](https://github.com/TitusKirch/skills/commit/6de12191422a1c460227d179e8ed3c5de3a860c0)), closes [#340](https://github.com/TitusKirch/skills/issues/340)
* **maintain-repo:** run a step as its own worker and escalate the dependency steps ([807a4d6](https://github.com/TitusKirch/skills/commit/807a4d6999fe96e54e9b6dfcc697e84bd282612b)), closes [#347](https://github.com/TitusKirch/skills/issues/347)
* **refine-issue-queue:** add skill ([8b3a6de](https://github.com/TitusKirch/skills/commit/8b3a6de7396cf603405ce3d1ac387bbbb4e4d11e)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue-queue:** leave pending proposals out on request ([e39144f](https://github.com/TitusKirch/skills/commit/e39144f9c99cdd3d0d519e200b47294c7616a002)), closes [#363](https://github.com/TitusKirch/skills/issues/363)
* **refine-issue-queue:** start a consensus pass as its first worker ([fb0dd72](https://github.com/TitusKirch/skills/commit/fb0dd72fc96d014d238756eaf298424fa72453bb)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue-queue:** start each worker as agents.refine-issue names it ([cb653a6](https://github.com/TitusKirch/skills/commit/cb653a6523e99785b836a15d119beb5e76155a7e)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** add an autonomous mode that collects questions instead of asking ([685cb4e](https://github.com/TitusKirch/skills/commit/685cb4eaca0e286fbfe2c66e636735601f9c783d)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** check the four standard questions on every issue ([7bf5965](https://github.com/TitusKirch/skills/commit/7bf59654e4d241871ba500395d55aec701392a43)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **refine-issue:** claim and record the two refinement states ([ab40d7e](https://github.com/TitusKirch/skills/commit/ab40d7e1e7aef8e4eb171606b857a17762ab6ac5)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **refine-issue:** coordinate a consensus pass as worker 1 under the queue ([8a19fd8](https://github.com/TitusKirch/skills/commit/8a19fd8c1929754ea8402094cb52043bc866846e)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** drop the untriaged marker when an attended pass records awaiting approval ([2ce9d81](https://github.com/TitusKirch/skills/commit/2ce9d811c964815ee0851e3a4e8b9c33dcf30a9d)), closes [#359](https://github.com/TitusKirch/skills/issues/359)
* **refine-issue:** emit the autonomous pass's questions as decision records ([e681ffb](https://github.com/TitusKirch/skills/commit/e681ffba163650a95664579371e6e6a078937981)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **refine-issue:** move fixed procedures into scripts and shorten the text ([385790b](https://github.com/TitusKirch/skills/commit/385790bae4a344e0b2ec872213d35ce953b2bbe8)), closes [#369](https://github.com/TitusKirch/skills/issues/369)
* **refine-issue:** name the proposal an unwritten pass's records belong to ([0debac8](https://github.com/TitusKirch/skills/commit/0debac830fd1020ad5b871c3d1a1b29aba498f7a)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **refine-issue:** refine with a consensus pair and hand on only disputes ([45e8718](https://github.com/TitusKirch/skills/commit/45e8718d335b09f6061bc04c914210045661fcd5)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** report the open decisions instead of interviewing when unattended ([e7d8f44](https://github.com/TitusKirch/skills/commit/e7d8f447ff56b96527e15bb8524a1b77298d2d9b)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **release:** detect release-me next to release-please ([8b327d6](https://github.com/TitusKirch/skills/commit/8b327d6449d7a278990a1825d53512a01cf8f630)), closes [#308](https://github.com/TitusKirch/skills/issues/308)
* **release:** fast-forward the earlier stages after the release PR merges ([8a168f8](https://github.com/TitusKirch/skills/commit/8a168f8b2e413e7f41e5b64f97c4bee4581001c2)), closes [#309](https://github.com/TitusKirch/skills/issues/309)
* **report-loop:** add skill ([f33c1d6](https://github.com/TitusKirch/skills/commit/f33c1d6c96063762c517575edff2389bae9fef01)), closes [#336](https://github.com/TitusKirch/skills/issues/336)
* **report-loop:** count findings from the verdict's findings record ([d717fde](https://github.com/TitusKirch/skills/commit/d717fde85277b63ce879bed8e90d40352038a289)), closes [#358](https://github.com/TitusKirch/skills/issues/358)
* **review-external-pr:** add skill ([61f81ce](https://github.com/TitusKirch/skills/commit/61f81ce4ebefee94fbb4b31f389c4e127d9aaf77)), closes [#335](https://github.com/TitusKirch/skills/issues/335)
* **review-issue:** block on an edge case only with a realistic trigger ([02e40cb](https://github.com/TitusKirch/skills/commit/02e40cbeff5a6137b730166c7543cda43435d9d1)), closes [#364](https://github.com/TitusKirch/skills/issues/364)
* **review-issue:** move fixed procedures into scripts and shorten the text ([ae189d4](https://github.com/TitusKirch/skills/commit/ae189d42bb0d38650f6c37145333cd3e1d12d437)), closes [#368](https://github.com/TitusKirch/skills/issues/368)
* **review-issue:** record a verdict's findings as JSON ([dfdc6b9](https://github.com/TitusKirch/skills/commit/dfdc6b92107ad797541065c4b436385958a8a867)), closes [#358](https://github.com/TitusKirch/skills/issues/358)
* **skills:** add a refine issue lock to the work lock ([77be2ce](https://github.com/TitusKirch/skills/commit/77be2ce45a2a796a8a8293ec413da812f62bf4b4)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **skills:** add a refinement drain lock to the work lock ([1392960](https://github.com/TitusKirch/skills/commit/1392960499c069b0d7db34b7bef089acdb44dbf7)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **skills:** add an attended switch for runs nobody is at the terminal for ([b5ecbfa](https://github.com/TitusKirch/skills/commit/b5ecbfa64415232febff9e8bab14189807c01c46)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **skills:** add the work.review.hardCap key to the config schema ([87181f8](https://github.com/TitusKirch/skills/commit/87181f819af74aae88e4ed4f453dac6f76e1eb5f)), closes [#327](https://github.com/TitusKirch/skills/issues/327)
* **skills:** carry the git refs a gate needs into the verification runner ([937d936](https://github.com/TitusKirch/skills/commit/937d93687416880d72e5caae6dd7266822430480)), closes [#354](https://github.com/TitusKirch/skills/issues/354)
* **skills:** define the decision record as a mirrored block ([acb8935](https://github.com/TitusKirch/skills/commit/acb89358ab67462080d0215227f2cc57c32ad3af)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **skills:** define the unit result as a mirrored block ([e37af1d](https://github.com/TitusKirch/skills/commit/e37af1d3a056ebdd9a683b1a976a4a4dec12a7fe)), closes [#324](https://github.com/TitusKirch/skills/issues/324)
* **skills:** end every work-loop unit with a unit result ([51ca252](https://github.com/TitusKirch/skills/commit/51ca25224b1f2bdbe06a806dc24b8d151eb8a7d2)), closes [#324](https://github.com/TitusKirch/skills/issues/324)
* **skills:** hold pushes to a shared branch while a review gate runs ([b56961b](https://github.com/TitusKirch/skills/commit/b56961b4451bb9ea30e9195ea0e5407d25af0049)), closes [#353](https://github.com/TitusKirch/skills/issues/353)
* **skills:** keep refine-issue's open-question block as the issue's record home ([d037365](https://github.com/TitusKirch/skills/commit/d037365da9185a69e7f48cbb32239fb907055817)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **skills:** layer a global and a repo-local config over the committed one ([e132368](https://github.com/TitusKirch/skills/commit/e13236841b0154301adf792d4f85ded14b9fa43f)), closes [#343](https://github.com/TitusKirch/skills/issues/343)
* **skills:** let the config resolver answer what the config block explained ([1813062](https://github.com/TitusKirch/skills/commit/1813062cf181851018ff53b7bf05f70be80a91c2)), closes [#366](https://github.com/TitusKirch/skills/issues/366)
* **skills:** move the unit result to version 2 for the renamed outcomes ([b722f89](https://github.com/TitusKirch/skills/commit/b722f89f2d934d30231336cc8d3de5990c4bcac6)), closes [#349](https://github.com/TitusKirch/skills/issues/349)
* **skills:** offer the refining and awaiting-approval states in the config ([2546762](https://github.com/TitusKirch/skills/commit/2546762d0dc55ebc22d32cdece9496ef2b54e2c0)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **skills:** point at an undecided feature from the skills that read it ([66dfe87](https://github.com/TitusKirch/skills/commit/66dfe879820dbe7ee917e1c3d3bcf4287a846e53)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **skills:** point at an undecided feature wherever a skill reads it ([54d9177](https://github.com/TitusKirch/skills/commit/54d9177a201fc1eb4aeddd4c9a73a7caa3ca2d3e)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **skills:** point at the triage comment and the autonomous append ([d5c8690](https://github.com/TitusKirch/skills/commit/d5c86909f9fc3eb1a51c67caf8c45f63b9f65eb1)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **skills:** remove write-gitignore in favour of gitignore-sync's own skill ([#370](https://github.com/TitusKirch/skills/issues/370)) ([074f133](https://github.com/TitusKirch/skills/commit/074f133a2b6152728e192e85d515b681d3668ebd))
* **skills:** rename the lifecycle labels and their config keys ([3701ba1](https://github.com/TitusKirch/skills/commit/3701ba14ff9b981cea46b3ab7e7762b55867e815)), closes [#349](https://github.com/TitusKirch/skills/issues/349)
* **skills:** rename the work-loop skills and two outliers ([affa5d9](https://github.com/TitusKirch/skills/commit/affa5d95cfd69b6ba8a536d745161fb3aa1724ab)), closes [#350](https://github.com/TitusKirch/skills/issues/350)
* **supervise-repo:** add skill ([75ef0ce](https://github.com/TitusKirch/skills/commit/75ef0cebd8ef1fd52c220b7493156ac3ae50bbc2)), closes [#363](https://github.com/TitusKirch/skills/issues/363)
* **sync-template:** add skill ([4286f9a](https://github.com/TitusKirch/skills/commit/4286f9ac5552d1a79dcc61ab0006cb44e67c2800)), closes [#339](https://github.com/TitusKirch/skills/issues/339)
* **tituskirch-skills-config:** add the launcher and agents root keys ([fb7da01](https://github.com/TitusKirch/skills/commit/fb7da017e8f1d93cf5ea2801943059fa992f8da6)), closes [#323](https://github.com/TitusKirch/skills/issues/323)
* **tituskirch-skills-config:** add the preview root key ([ca8c28b](https://github.com/TitusKirch/skills/commit/ca8c28b16803e04ea0af82f0dde585080be4f40d)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **tituskirch-skills-config:** export undecided features as decision records ([63870c2](https://github.com/TitusKirch/skills/commit/63870c220c4d57097842d069224a69f7acaf220e)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **tituskirch-skills-config:** give each maintain-repo step a worker of its own ([3327114](https://github.com/TitusKirch/skills/commit/332711450e4072faafbd3f644a43cf1f7f0473e3)), closes [#347](https://github.com/TitusKirch/skills/issues/347)
* **tituskirch-skills-config:** give refine-issue one worker or a consensus pair ([bab6046](https://github.com/TitusKirch/skills/commit/bab60462e9ccdc27f6fcb1fb062d1ebcbe3505b5)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **tituskirch-skills-config:** let work-implement name a hard worker ([2218656](https://github.com/TitusKirch/skills/commit/2218656e2087d78a03e640d21ee55fbb4adf1ac1)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **tituskirch-skills-config:** mark opt-in features in the schema and ship their catalogue ([77a5556](https://github.com/TitusKirch/skills/commit/77a55561d0f18715bfea6cdd1e105a631677aa7e)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **tituskirch-skills-config:** offer every opt-in and tell a deferral from an update ([0fe0856](https://github.com/TitusKirch/skills/commit/0fe0856cb10e4d785a6b306ec6dcde30609eb52f)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **tituskirch-skills-config:** offer the features a repo has not decided ([15972bc](https://github.com/TitusKirch/skills/commit/15972bc0d586dccc6884e3fd4b914a69124c1c88)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **tituskirch-skills-config:** offer the triage comment and the autonomous append ([1922479](https://github.com/TitusKirch/skills/commit/19224790830c3e07a946194c1790233eb3c51a77)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **triage-inbox:** add skill ([431ada3](https://github.com/TitusKirch/skills/commit/431ada373493ff1ca34f80150f092bd9bcc01d96)), closes [#332](https://github.com/TitusKirch/skills/issues/332)
* **update-deps:** deny dependency-shipped skills that overlap a house skill ([6130f59](https://github.com/TitusKirch/skills/commit/6130f59d2f53df34d99b14ae76784325ce36dd57)), closes [#307](https://github.com/TitusKirch/skills/issues/307)
* **work-implement-queue:** continue past a worker whose brief changed ([c7f426d](https://github.com/TitusKirch/skills/commit/c7f426d1286597d2d635bc3b9fd0b54f0829e4b5)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement-queue:** launch an unattended drain under attended: false ([a509032](https://github.com/TitusKirch/skills/commit/a509032a74c6414a55703e8cb437210fcbde8108)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **work-implement-queue:** start the hard worker an approved brief asks for ([76d115c](https://github.com/TitusKirch/skills/commit/76d115cb39f38eeebea5b01e6b815952595cdee2)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **work-implement-queue:** start workers through the configured launcher ([4606283](https://github.com/TitusKirch/skills/commit/460628350c6dac411854a2230eb65e453518f484)), closes [#323](https://github.com/TitusKirch/skills/issues/323)
* **work-implement:** give the issue back when a human's Decided block lands before the push ([e3a5e9c](https://github.com/TitusKirch/skills/commit/e3a5e9c93327914212c56d0e9187b9145d13511f)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement:** keep review fixes local and stop on open decisions ([ced371e](https://github.com/TitusKirch/skills/commit/ced371ed546395c006f5d934bc67a8e1bfd158d9)), closes [#328](https://github.com/TitusKirch/skills/issues/328)
* **work-implement:** name the conflict and diagnosis skills in the work config ([8af6efa](https://github.com/TitusKirch/skills/commit/8af6efa3497b370b3b431d80162c2d8c918c2c5a)), closes [#351](https://github.com/TitusKirch/skills/issues/351)
* **work-implement:** never select an issue in a refinement state ([5c8ff79](https://github.com/TitusKirch/skills/commit/5c8ff79e0d96a4594c1ec17542c88cc7ef52cd6a)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **work-implement:** pick a queued issue's worker from its approved brief ([6c68871](https://github.com/TitusKirch/skills/commit/6c688713912f960935bad15a78efa6645ad4b2bf)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **work-implement:** write comments only for why, invariants and workarounds ([13edde4](https://github.com/TitusKirch/skills/commit/13edde4bfde37fa5b4f779a4d509a9d22d1425fc)), closes [#329](https://github.com/TitusKirch/skills/issues/329)
* **work-review-queue:** launch an unattended drain under attended: false ([a2c3a1f](https://github.com/TitusKirch/skills/commit/a2c3a1f88c137887ff2e01420f72131a7ef6f93c)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **work-review:** attribute a red CI check and pick up a late CI result ([5cdc393](https://github.com/TitusKirch/skills/commit/5cdc3936203011540aae30526a7242a05e4cd833)), closes [#333](https://github.com/TitusKirch/skills/issues/333)
* **work-review:** block only on a red gate, a missed requirement or a severe defect ([a709817](https://github.com/TitusKirch/skills/commit/a70981797a4af5e34e3d62713ca888a46bd2dcf5)), closes [#325](https://github.com/TitusKirch/skills/issues/325)
* **work-review:** judge a pushed head against a Decided block added after the push ([b306529](https://github.com/TitusKirch/skills/commit/b30652921024c5cbcfeebe520030b6a417cc8002)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** limit rounds by progress, not by a fixed count ([743799c](https://github.com/TitusKirch/skills/commit/743799cb3241a5f5604374eb59914b73c0d5ae02)), closes [#327](https://github.com/TitusKirch/skills/issues/327)
* **work-review:** route non-blocking hints to a list, a collection issue or follow-up issues ([699818d](https://github.com/TitusKirch/skills/commit/699818d720678dc2d9ccc94c50c10ec9211ac7a7)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** size the review's gate to the change ([538f205](https://github.com/TitusKirch/skills/commit/538f205919d5ce46281c38e64e6f930e12ba0265)), closes [#310](https://github.com/TitusKirch/skills/issues/310)
* **write-devcontainer:** add skill ([1461c19](https://github.com/TitusKirch/skills/commit/1461c19fd4d58180424ed0ba43b4d714876f5b55)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-devcontainer:** read where a client reaches the app from the preview route ([7d98c6d](https://github.com/TitusKirch/skills/commit/7d98c6d041281c5b83855a3db42712e9d34abb89)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **write-readme:** name the detected release tool in the Versioning block ([3e5b180](https://github.com/TitusKirch/skills/commit/3e5b18073640e40929d44f0806fc8440c8ce02d5)), closes [#308](https://github.com/TitusKirch/skills/issues/308)
* **write-readme:** read the attended switch so an unattended run proceeds after the preview ([5feb2da](https://github.com/TitusKirch/skills/commit/5feb2dac4b4877f3c4a774fff399e2746138423c)), closes [#317](https://github.com/TitusKirch/skills/issues/317)


### Bug Fixes

* **address-review:** bind the push to the head repository and read every page ([d725065](https://github.com/TitusKirch/skills/commit/d72506503cb6ecdcb4440de055c1b62483c3c5d5)), closes [#334](https://github.com/TitusKirch/skills/issues/334)
* **address-review:** publish the confirmed branch without following tags ([da4a528](https://github.com/TitusKirch/skills/commit/da4a528a6d5f8e54e429343bdc150930d8874b2d)), closes [#334](https://github.com/TitusKirch/skills/issues/334)
* **address-review:** push the previewed commit and bind the push by transport ([e0f0fbd](https://github.com/TitusKirch/skills/commit/e0f0fbd92ddc932859d109126f72d255e6d87b22)), closes [#334](https://github.com/TitusKirch/skills/issues/334)
* **address-review:** run the checks on the edited tree ([5687c5e](https://github.com/TitusKirch/skills/commit/5687c5e9a99f178f785f9d21f72cbef3a5cbdd6d))
* **address-review:** stream thread pages, bind the push by port and keep tokens out ([db9c254](https://github.com/TitusKirch/skills/commit/db9c2549d6d0a3acc14cdd6aa57f9e6705aba295)), closes [#334](https://github.com/TitusKirch/skills/issues/334)
* **atomic-commit:** keep a staged submodule out of somebody else's commit ([a2b410c](https://github.com/TitusKirch/skills/commit/a2b410c8c0de948a73dac9cacec07bea17e082a5))
* **atomic-commit:** keep the rest staged when a staged part is approved ([60b9ad1](https://github.com/TitusKirch/skills/commit/60b9ad1fd2183dae16337e7e652695e1a9a75387))
* **atomic-commit:** leave foreign staging out of a commit made from a subdirectory ([bdb5a3a](https://github.com/TitusKirch/skills/commit/bdb5a3a413a497de0940eca5fdc8b216acd9368b))
* **atomic-commit:** print one plan that rolls back and name a local issue by its path ([054c6d9](https://github.com/TitusKirch/skills/commit/054c6d903ddaa5d4833229a279466de20c101d29))
* **atomic-commit:** print plan commands that keep foreign staging out ([c6dbeda](https://github.com/TitusKirch/skills/commit/c6dbedacaaa2f4fa634315d0b61235e67c878c6c))
* **atomic-commit:** stop on a pending merge and give every run its own patch directory ([9ee7e70](https://github.com/TitusKirch/skills/commit/9ee7e709090fbada6799c3a495e501bde834e497))
* **configure-tituskirch-skills:** check a Linear queue by its real tracker ([24a0d18](https://github.com/TitusKirch/skills/commit/24a0d18cc91be28ee636df10e5080bedf061dca0))
* **configure-tituskirch-skills:** export a config record's revision without git filters ([c1196d3](https://github.com/TitusKirch/skills/commit/c1196d35a6ee86cdb9637b33ed41a1a0a10684ed))
* **configure-tituskirch-skills:** refuse a repo-local file in a bare repository ([9aa48ad](https://github.com/TitusKirch/skills/commit/9aa48ad23e17f0f3bd0b541acbb489da007fb23a))
* **configure-tituskirch-skills:** require no queue of an inherited tracker ([947c066](https://github.com/TitusKirch/skills/commit/947c066f9f068e1fc9f667761a88d225792a19c4))
* **configure-tituskirch-skills:** run the printed resolver call from any repo ([2ce86c2](https://github.com/TitusKirch/skills/commit/2ce86c253d787374d396af1d242a6fc6c89abea1))
* **configure-tituskirch-skills:** set up release-me and the GitLab queue ([c923125](https://github.com/TitusKirch/skills/commit/c92312518848bcc24c0a4aa3f68ddc96891230eb))
* **decide:** bind a returned answer to its export and re-read before the write ([f4bd2a1](https://github.com/TitusKirch/skills/commit/f4bd2a18fc99f99c3c545fecb16ea8a5ee5c16e1)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **decide:** bind a returned answer to the exported text and its retry to done ([c787a69](https://github.com/TitusKirch/skills/commit/c787a6919d0321ff6c0a4a6238941547c141d726)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **decide:** hash an artifact from the repo root ([e2a4c2b](https://github.com/TitusKirch/skills/commit/e2a4c2b7982b2f4da7b9491e4e15c2c186e300a4))
* **decide:** keep free answers and never write over an edit made meanwhile ([85a1e82](https://github.com/TitusKirch/skills/commit/85a1e824e1d8f0a945e89c218d096d81d876572f))
* **decide:** re-read the issue's revision with its body before the write ([c98e8b7](https://github.com/TitusKirch/skills/commit/c98e8b7aa87c389fce76d7344864750d5a49cae2)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **handoff:** allocate ids from anywhere in the repo and resume a local note ([b9dce1c](https://github.com/TitusKirch/skills/commit/b9dce1c185ec3c1348bfa33ab46c48b89cd031c1))
* **handoff:** ask where the remote was not read or two branches claim one handoff ([8b9e57c](https://github.com/TitusKirch/skills/commit/8b9e57c5b0c78406c7ee2868b423a3fed4df476c))
* **handoff:** count the remote's notes too when no id was asked ([e425727](https://github.com/TitusKirch/skills/commit/e425727e6f6eeda53bbd08f85bfe4efdaf5fe569))
* **handoff:** find a handoff on any branch of the remote ([b01046e](https://github.com/TitusKirch/skills/commit/b01046eb710d2c47009dc30305f77e190dde909f))
* **handoff:** keep ignored files on resume and count ids the remote holds ([2c42992](https://github.com/TitusKirch/skills/commit/2c429926b029f9f7152bce15c6653dc6a1b18134))
* **handoff:** name work that was parked on the branch since ([9ef1589](https://github.com/TitusKirch/skills/commit/9ef1589f772fbb72561b305c1b8cf0d0a37114c8))
* **handoff:** push the work and the document when work is parked again ([e4d564b](https://github.com/TitusKirch/skills/commit/e4d564ba07225f1b1e358d8a60ab16b7c183ca99))
* **handoff:** search only live branches and end on the one to resume ([364a69c](https://github.com/TitusKirch/skills/commit/364a69cb9afa8edf55ef86fcd0069180f81e45be))
* **handoff:** search without losing old ids and resume on any remote ([22723f3](https://github.com/TitusKirch/skills/commit/22723f35967999862d88cabd688df49e4de944ae))
* **implement-issue-queue:** reclaim a crashed re-work as a re-work ([dfab2ca](https://github.com/TitusKirch/skills/commit/dfab2cad7f3d8b69ef6548e455580c51a173b564))
* **implement-issue-queue:** reclaim to approved only over text somebody approved ([9f2c14e](https://github.com/TitusKirch/skills/commit/9f2c14e4b9a5cc47e5511140d4ca6d5b41b31a47))
* **implement-issue-queue:** run again at once for an issue that arrived below the cap ([5076881](https://github.com/TitusKirch/skills/commit/5076881925714a0a8aab9b400a98ca8f9241e015))
* **implement-issue-queue:** start a dependent once its prerequisite's queue branch landed ([7db606b](https://github.com/TitusKirch/skills/commit/7db606b829c184e26d858025f320ca8d8a19976a))
* **implement-issue-queue:** stop before the lock where no worker could write the local store ([9217829](https://github.com/TitusKirch/skills/commit/9217829891027db99d32c51c4989dcd8670e3a7d))
* **implement-issue:** check who sent a re-work back beside who approved the text ([ac85d8e](https://github.com/TitusKirch/skills/commit/ac85d8e501e3508480904af6fffb03bf8baffda3))
* **implement-issue:** count a prerequisite whose queue branch has landed ([a8d877b](https://github.com/TitusKirch/skills/commit/a8d877ba0a442ee86fd10a6f81524b6fdbb3845e))
* **implement-issue:** cut a fresh issue branch from the fetched remote base ([9b1f627](https://github.com/TitusKirch/skills/commit/9b1f627b3952691adf97f8385210d2eb4f62b23b))
* **implement-issue:** give a changed brief one outcome in the unit result ([7a1f399](https://github.com/TitusKirch/skills/commit/7a1f39920db5dbd39a31aa0c1ba932335090785d))
* **implement-issue:** hand off from the claimed state with the lease label off ([53cd565](https://github.com/TitusKirch/skills/commit/53cd5653d6ab8585709425fc94b825b926d37442))
* **implement-issue:** hold a Claude Code worker's deletions to its own directories ([5be4e71](https://github.com/TitusKirch/skills/commit/5be4e7119c406bf682772d07fdb74e761ac29320)), closes [#355](https://github.com/TitusKirch/skills/issues/355)
* **implement-issue:** keep a Claude Code worker's cleanup from waiting at a prompt ([7558471](https://github.com/TitusKirch/skills/commit/7558471a090a73976d1ccea0abee5d0e9c30cfed)), closes [#355](https://github.com/TitusKirch/skills/issues/355)
* **implement-issue:** keep GitLab assignees and select Linear re-work ([98495c4](https://github.com/TitusKirch/skills/commit/98495c4f45f205c49ecd1ceefe1d89ed9fdf9bbb))
* **implement-issue:** keep people's drafts, withdrawals and checkouts out of a run's way ([da60d25](https://github.com/TitusKirch/skills/commit/da60d2593b053c820b9b9ef46af1fee7b9aedf8a))
* **implement-issue:** leave what a person took out, committed or drafted where it is ([5e6651f](https://github.com/TitusKirch/skills/commit/5e6651f5eb0f27c141139d3eaa79dd4b2329b54d))
* **implement-issue:** let a Claude Code worker look up rm in a shell -c script ([b2bacf0](https://github.com/TitusKirch/skills/commit/b2bacf0a1eb47101b7f0dfa141f2b14590f6250f)), closes [#355](https://github.com/TitusKirch/skills/issues/355)
* **implement-issue:** let only the approved label move the approved text forward ([0565d92](https://github.com/TitusKirch/skills/commit/0565d9257064655602c1932a5354e82dc549f7b5))
* **implement-issue:** name work that arrived below the cap as work remaining ([0a24ac0](https://github.com/TitusKirch/skills/commit/0a24ac08b462bd52801796b8fb1299bc922558b9))
* **implement-issue:** refuse the local store in a worktree of a bare repository ([580e03f](https://github.com/TitusKirch/skills/commit/580e03f040906da5b3ed354cd024310ab3db4689))
* **implement-issue:** restore the rules the shorter text and scripts had lost ([da6dda4](https://github.com/TitusKirch/skills/commit/da6dda42c33a354f35a66aae353fbce34cd5701e)), closes [#367](https://github.com/TitusKirch/skills/issues/367)
* **implement-issue:** run the printed helpers from any repo and match labels by case ([ff21cdd](https://github.com/TitusKirch/skills/commit/ff21cddb390c311f5c19a10dd5794a2ac36f0047)), closes [#367](https://github.com/TitusKirch/skills/issues/367)
* **implement-issue:** start a shared branch that is only behind at the tip of the remote ([fc09d23](https://github.com/TitusKirch/skills/commit/fc09d23a06d4f2a8b8133b3c8fd2855c0dcd069a))
* **implement-issue:** stop before the lock where local issue files and the shared branch differ ([3dd04b3](https://github.com/TitusKirch/skills/commit/3dd04b33ee740db4801ee4b6ab7cb7ef954a38aa))
* **implement-issue:** stop on a push the shared branch refuses for good ([cec4a7e](https://github.com/TitusKirch/skills/commit/cec4a7e336e53b0b0ce78745924a52c785cd95d1))
* **implement-issue:** treat a silent worker as indeterminate ([ba9fae6](https://github.com/TitusKirch/skills/commit/ba9fae673a706cbd93e79b1c1b15e345558a1aa6)), closes [#363](https://github.com/TitusKirch/skills/issues/363)
* **issue:** file a local issue only on the branch that holds the tracker ([097336c](https://github.com/TitusKirch/skills/commit/097336c1f0f33ab605a5c0242a826e21e48bc22a))
* **issue:** file no local issue outside a repository and stop on an empty description ([53e7d0f](https://github.com/TitusKirch/skills/commit/53e7d0fd4598957cf9b7e15825421dbf87635efb))
* **issue:** send GitLab descriptions whole and never file a local issue in a bare repository ([ba2b512](https://github.com/TitusKirch/skills/commit/ba2b5120aaafe8f84e99030be3934695d0e8db8d))
* **maintain-repo:** count a run logged under a step's old name for its new one ([e6bef0b](https://github.com/TitusKirch/skills/commit/e6bef0bb7bc0106e4ccb34ac1d1ba309f4809bd0)), closes [#350](https://github.com/TitusKirch/skills/issues/350)
* **maintain-repo:** hand a step's worker its limits, role and failure evidence ([2cb7b39](https://github.com/TitusKirch/skills/commit/2cb7b3912ad9a72c9727403dbc68a14f2a1f3ec9)), closes [#347](https://github.com/TitusKirch/skills/issues/347)
* **maintain-repo:** hold the committed schedule against the schema too ([07b0fae](https://github.com/TitusKirch/skills/commit/07b0fae70cc8b04fb6e36abb097df1f0cd3c3599))
* **maintain-repo:** keep a step due when preflight skipped it ([8eeead0](https://github.com/TitusKirch/skills/commit/8eeead01daf50cdefab2289fd1cae1ae8c5bbc8d))
* **maintain-repo:** keep ignored local files on the switch to the base ([41dd9b1](https://github.com/TitusKirch/skills/commit/41dd9b1807742fcfb3a735b96c9246b09b0976cd))
* **maintain-repo:** let only a committed schedule make a step due ([7619ed8](https://github.com/TitusKirch/skills/commit/7619ed894243a36523a74042e65691b0ab434ae4))
* **maintain-repo:** log only a missing or disabled skill without an attempt ([e92c839](https://github.com/TitusKirch/skills/commit/e92c839c1d1eddb06f6cbd852b03cb4b27d785c1))
* **maintain-repo:** read the schedule check's history and inputs strictly ([709241c](https://github.com/TitusKirch/skills/commit/709241c18b7a593175b6d8c6db582c94677d5334)), closes [#340](https://github.com/TitusKirch/skills/issues/340)
* **maintain-repo:** read the schedule with a native Windows jq ([a5f0dfb](https://github.com/TitusKirch/skills/commit/a5f0dfbc492ed9c326ad409d1929114c83d71975))
* **maintain-repo:** record a due step that cannot run here ([2fb9502](https://github.com/TitusKirch/skills/commit/2fb9502d5f9760cdee09178452629e1045e8b0f1))
* **maintain-repo:** report schedule keys the schema does not know ([2fa7da2](https://github.com/TitusKirch/skills/commit/2fa7da2482744b2046aad16afb48ceb141e37488)), closes [#340](https://github.com/TitusKirch/skills/issues/340)
* **maintain-repo:** send a second red request head to the human and accept a discovery failure ([58bd6d9](https://github.com/TitusKirch/skills/commit/58bd6d97c0a098ce6d45e07e3efea157a76474c3)), closes [#347](https://github.com/TitusKirch/skills/issues/347)
* **merge-deps:** bind branch cleanup to the assessed head and the response status ([076e277](https://github.com/TitusKirch/skills/commit/076e277b35a4208ba259d688c175454d6bc26640)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **merge-deps:** count a queued merge against the cap ([7d49f3b](https://github.com/TitusKirch/skills/commit/7d49f3b4cc810dd1ee18412d147a6687a480ab68))
* **merge-deps:** hold a default-branch merge when nobody is at the terminal ([2a5ec34](https://github.com/TitusKirch/skills/commit/2a5ec348bb8d6aa18ad40b49b9e29822225eb25e)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **merge-deps:** hold a GitHub request somebody else pushed to ([4c02521](https://github.com/TitusKirch/skills/commit/4c025213b8f5831f05a9cf62f321ec9711b49530))
* **merge-deps:** leave the source branch to a human on an unattended merge ([5b8c79e](https://github.com/TitusKirch/skills/commit/5b8c79efd6e1896b84b5034d43df3d1ef0b49e38)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **merge-deps:** offer branch cleanup only for a source branch still at the assessed head ([17d1df4](https://github.com/TitusKirch/skills/commit/17d1df4164ebed11dd1b00752ec1c6200d50d5f8)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **merge-deps:** reclaim only its own worktree before checking a request out ([42013c8](https://github.com/TitusKirch/skills/commit/42013c862263bc69f4b7af24de11741452149535))
* **merge-deps:** spend no slot of the cap on a merge the forge refused ([62b14e5](https://github.com/TitusKirch/skills/commit/62b14e5d97fa3b4f6977ad683600f60bd200ce5f))
* **merge-deps:** tick the Renovate dashboard only for the cascade's own requests ([787d249](https://github.com/TitusKirch/skills/commit/787d249abee1f78e28af4ce83b2bd7158ed9555e))
* **prune-adrs:** carry the links of an imported record over with its copy ([dc4395d](https://github.com/TitusKirch/skills/commit/dc4395df4ac8b5186253e24a2a6df2de282f114f))
* **prune-adrs:** follow a site route of an import by id and slug ([0f44b6a](https://github.com/TitusKirch/skills/commit/0f44b6a85358dbbfdb82185dce9d0e19a45abe42))
* **prune-adrs:** hold a removal that another team's log still links to ([c6be543](https://github.com/TitusKirch/skills/commit/c6be5430776b0ffcca7af701b8195cf644f608ac))
* **prune-adrs:** keep a link's site and locale and compare table rows singly ([ff1d602](https://github.com/TitusKirch/skills/commit/ff1d602956b9fe5f71b91221757c7488730cb02c))
* **prune-adrs:** keep site routes, root paths and the provenance check right ([9645b7f](https://github.com/TitusKirch/skills/commit/9645b7f3f851388bd6c13a195009b59098f24723))
* **prune-adrs:** keep the suffix and the full stop of a path that ends a sentence ([836f26f](https://github.com/TitusKirch/skills/commit/836f26f56e8802b7b724f963203a50c44c101b97))
* **prune-adrs:** leave another team's log alone and compare list items singly ([0c03bd8](https://github.com/TitusKirch/skills/commit/0c03bd81b37351d476b626a5ff30503d666fb838))
* **prune-adrs:** lose no record and no citation to a run that reports clean ([dcf6465](https://github.com/TitusKirch/skills/commit/dcf646515d904ecf9a21291fdcce3f8459e6bd0f))
* **prune-adrs:** note where the file name of a removed record still stands ([9fb140d](https://github.com/TitusKirch/skills/commit/9fb140d43eead1a6ace58a2f830763d2f27dc4e2))
* **prune-adrs:** see a link inside a footnote before dropping its record ([c735881](https://github.com/TitusKirch/skills/commit/c73588172322cef83c215438b2bae04651a7469a))
* **prune-adrs:** stop writing the URL of a reference definition twice ([14c9e44](https://github.com/TitusKirch/skills/commit/14c9e443bdc9ecb5de011900cfdb9b7e635d0141))
* **prune-adrs:** undo an interrupted run and refuse before the first write ([cc7ba03](https://github.com/TitusKirch/skills/commit/cc7ba03f2106d4559f46063db30814b375761af8))
* **prune-branches:** check both GitLab protection reads before using them ([de8701b](https://github.com/TitusKirch/skills/commit/de8701bf19f778783faac5def9dc3ef3ef33d920))
* **prune-branches:** delete only the confirmed side, in the repository that was read ([f65b485](https://github.com/TitusKirch/skills/commit/f65b4853b69ff0506fd53720971a1418abab76e9))
* **prune-branches:** take forge evidence only from the repository the remote fetches ([aa5d88d](https://github.com/TitusKirch/skills/commit/aa5d88d3a56d5ffd0af4cf0914bed9b9ecf8be7c))
* **prune-comments:** protect a docstring that is a body's only statement ([a374558](https://github.com/TitusKirch/skills/commit/a374558eb28ceed8ec7c1f4fc2c9e7cb5f268dee))
* **prune-comments:** protect a lone docstring only in a function or class ([08c4b36](https://github.com/TitusKirch/skills/commit/08c4b36a5664e4c785e1a161202aae0aa7b6bfac))
* **pull-request:** bring commits that only the local base holds into the summary ([2aea659](https://github.com/TitusKirch/skills/commit/2aea659d6189f6cb83c5f74631add641cf8e32b7))
* **pull-request:** fetch the published head where the user named the base too ([a163530](https://github.com/TitusKirch/skills/commit/a16353087a314f4867791ffa075779fb4bbcf1f5))
* **pull-request:** leave out what any copy of the base already has ([1c0bf76](https://github.com/TitusKirch/skills/commit/1c0bf766b313c5a5cc685145b173aa6fd88c9c12))
* **pull-request:** never close a forge issue for a local one ([5b7a297](https://github.com/TitusKirch/skills/commit/5b7a2976270ee9032f856425d46003ba20d32462))
* **pull-request:** send a merge request description whole, or not at all ([9aab362](https://github.com/TitusKirch/skills/commit/9aab362a666ec84832cc402ecbff7a375a565644))
* **pull-request:** stop on an empty description file and list open merge requests ([474dfd2](https://github.com/TitusKirch/skills/commit/474dfd25689fb55f9f5650ecdf638b62a31406ea))
* **pull-request:** stop where the published head is ahead of the plan ([fabadca](https://github.com/TitusKirch/skills/commit/fabadca788bb73a27a7c0716e06577e0313337d8))
* **pull-request:** take a head deleted on the remote for an unpublished branch ([738ee97](https://github.com/TitusKirch/skills/commit/738ee97c7401f4ded1ad902950a40bd9724c7fdd))
* **record-demo:** render the docs example as the caller ([f903bb7](https://github.com/TitusKirch/skills/commit/f903bb75477c7ce1478888ee17ac0816efb860be))
* **refine-issue-queue:** count stale claims in the next batch and defer only ledger entries ([536279e](https://github.com/TitusKirch/skills/commit/536279e8d6afeeac5733dfd196bbba8d10cb67ae)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue-queue:** defer pending writes, recheck intake and ask only what is open ([f64d97f](https://github.com/TitusKirch/skills/commit/f64d97ff73dc5d4a769e35d70fe62b7c79f01cd2)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue-queue:** keep a pending proposal's entry while its issue is out of the intake ([2cd0892](https://github.com/TitusKirch/skills/commit/2cd0892623a90f03e3236a7d88926228cc074b05)), closes [#363](https://github.com/TitusKirch/skills/issues/363)
* **refine-issue-queue:** let a complete local issue leave the intake ([a668926](https://github.com/TitusKirch/skills/commit/a6689265badaac20d1df6db97f9da790d3c3d81e))
* **refine-issue-queue:** read a Linear parent's children by parentId ([4136b7b](https://github.com/TitusKirch/skills/commit/4136b7b5e0de2b79ea3e64695a2753da0d7fd9eb))
* **refine-issue-queue:** recheck the open state and restart a capped drain only on progress ([d349389](https://github.com/TitusKirch/skills/commit/d349389d563ac6ed47f3936670a8ce71c616a316)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue-queue:** stop on an entry naming both run and consensus ([2d965bd](https://github.com/TitusKirch/skills/commit/2d965bd93b864e45d8d8ce2f29577e5e2b235539)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** accept only a claim's own transition and keep a release-time mode change on local ([9f0ddf9](https://github.com/TitusKirch/skills/commit/9f0ddf90660f359343e774a797b6f6a90cb004c0)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **refine-issue:** account for a pending question in a consensus draft ([2ce0204](https://github.com/TitusKirch/skills/commit/2ce02048c554b8f1a463e3455c0497ff9380582a)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** append unattended only where the tracker keeps intervening text ([cc42d5d](https://github.com/TitusKirch/skills/commit/cc42d5dfaef25ea3d2024ff5951c394441843751)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** bind a local hand-over to the revision the pass left ([c200302](https://github.com/TitusKirch/skills/commit/c200302e7a132b8a7e0704b71cc63ce56df22d99))
* **refine-issue:** bind a proposal only to the questions a pending append holds ([a28ddd9](https://github.com/TitusKirch/skills/commit/a28ddd91628c85ea835c542dba5096b311eb6a0b)), closes [#337](https://github.com/TitusKirch/skills/issues/337)
* **refine-issue:** bind the autonomous append to what was read and approved ([b1a5aba](https://github.com/TitusKirch/skills/commit/b1a5aba70cb821aa271e100a3e3ffaaa964ffe0a)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** check a consensus entry only where one exists ([29f5cb0](https://github.com/TitusKirch/skills/commit/29f5cb0cc0f2a5a838bb96722b090461f822284a)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** commit the answers of a second local pass without a claim ([280fada](https://github.com/TitusKirch/skills/commit/280fada6a4b956b8247750c2b60b6d92d3011fba))
* **refine-issue:** count a proposed decision that names what it beat ([956b4b5](https://github.com/TitusKirch/skills/commit/956b4b5d4ec2baf7e681bd7c0ca77609224fdd93)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** count a question's options past an unrelated bullet ([9831e8d](https://github.com/TitusKirch/skills/commit/9831e8d0dfeb2053f658061dc1291fae900efc5c)), closes [#361](https://github.com/TitusKirch/skills/issues/361)
* **refine-issue:** count only real question entries when a local claim is recovered ([0a4d191](https://github.com/TitusKirch/skills/commit/0a4d19158909220af8eb344869d44265ddbbe9b8)), closes [#356](https://github.com/TitusKirch/skills/issues/356)
* **refine-issue:** draft and check every point a consensus sorted ([0aae8c6](https://github.com/TitusKirch/skills/commit/0aae8c69ee6279c202df8b4799a5c347f084cfe5)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** give every exhausted consensus check an outcome ([a5a8496](https://github.com/TitusKirch/skills/commit/a5a84963c0c20ce37867638dd7fc5aaee069fa5e)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** hand over a local issue that needed no append ([63b7f42](https://github.com/TitusKirch/skills/commit/63b7f4215455040de620c83ea9bdf5fef8fe20ba))
* **refine-issue:** keep a maintainer's copy and judge only a real claim on local ([7692dd8](https://github.com/TitusKirch/skills/commit/7692dd89c57083e633d65cba62d1054db0a6d562)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **refine-issue:** keep a maintainer's file and mode and compare a claim byte for byte on local ([166671c](https://github.com/TitusKirch/skills/commit/166671cad00568e85420ca61f3c9079c2a5cb084)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **refine-issue:** leave ambiguous local claims for a human and match issue paths literally ([0c139d8](https://github.com/TitusKirch/skills/commit/0c139d803c11a0deb8dfccc63b2d61f49ec05b3c)), closes [#356](https://github.com/TitusKirch/skills/issues/356)
* **refine-issue:** let a local pass release its claim over its own append ([9e45557](https://github.com/TitusKirch/skills/commit/9e45557851e9c66297fd620e3b2fa2df2ccd0d9b))
* **refine-issue:** let no code fence hide a reused question id ([b75e18a](https://github.com/TitusKirch/skills/commit/b75e18a479448edc6d2eb786a56a3006851911f4)), closes [#356](https://github.com/TitusKirch/skills/issues/356)
* **refine-issue:** limit the missing hard worker note to a configured entry ([9165ef6](https://github.com/TitusKirch/skills/commit/9165ef6b28f5bf44265e8fc88a5baaa0569f3d02)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **refine-issue:** match the grant's store as a pathspec and fail a partial candidate read ([87f2f34](https://github.com/TitusKirch/skills/commit/87f2f347104cb5a69cb0531de4063fe645dcaaf4)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue:** never take a failed read or write for an empty or finished one ([1b45325](https://github.com/TitusKirch/skills/commit/1b4532517ebe4d1ecb6e068e8c814c151e0b586b)), closes [#369](https://github.com/TitusKirch/skills/issues/369)
* **refine-issue:** read "no agent-decided entry" as a denial ([b60d879](https://github.com/TitusKirch/skills/commit/b60d87924d99ea7a8a2fad692ab5982c8a3cc0ac)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** read a local question block's grammar from its header ([5515674](https://github.com/TitusKirch/skills/commit/55156749deea40ba00d81af7ebf7505afd5122ce)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** read a recovered record's marker from the crashed pass ([7d688eb](https://github.com/TitusKirch/skills/commit/7d688eb4b40b7e0faf97af6113f4408f6db84002)), closes [#359](https://github.com/TitusKirch/skills/issues/359)
* **refine-issue:** read every page of the candidate list ([7ec29cb](https://github.com/TitusKirch/skills/commit/7ec29cba465a3ef26c97bd78e0060fc64344496d)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue:** read the append grant from the tree that holds the store ([3514556](https://github.com/TitusKirch/skills/commit/3514556977f9d6618ad08294c71072ff36464d63)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** read the append grant past every unpushed store commit ([e98e7da](https://github.com/TitusKirch/skills/commit/e98e7da537109d45a772f1a199315eff8cb331c9)), closes [#320](https://github.com/TitusKirch/skills/issues/320)
* **refine-issue:** read the store's fetched base tip when nothing tracks it ([11caddc](https://github.com/TitusKirch/skills/commit/11caddc2b3be9b93add7ed56a9a954849446eeee)), closes [#318](https://github.com/TitusKirch/skills/issues/318)
* **refine-issue:** read the whole GitLab discussion ([216f81a](https://github.com/TitusKirch/skills/commit/216f81af5417942bb1f84d6ce0620bca17693639))
* **refine-issue:** record the refinement states only on a stored brief ([d8c2f58](https://github.com/TitusKirch/skills/commit/d8c2f5810844ebaf62c52ad02a4b9718474990c2)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **refine-issue:** recover a stale local claim after a consensus append ([c28beed](https://github.com/TitusKirch/skills/commit/c28beed9f392374ff22ba35e7f5e689ebb4383de)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** remove the approval-inbox label when the human approves ([a29b5e3](https://github.com/TitusKirch/skills/commit/a29b5e3d08444483421db2ad09fb3b50ca89eb7f)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **refine-issue:** require question text before a consensus marker ([5ecda94](https://github.com/TitusKirch/skills/commit/5ecda94fe4e57cce650f46de6b20e86253917bb9)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** say an Implement: hard entry counts wherever a line starts with it ([d0b9bd3](https://github.com/TitusKirch/skills/commit/d0b9bd3f134eea9733479c4c04a8852c9232dadf)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **refine-issue:** say the queue holds a hard brief with no hard worker ([d62255b](https://github.com/TitusKirch/skills/commit/d62255b10fbe6c1bce88701c4fd7a127b33344af)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **refine-issue:** say the queue's coordinator starts worker 2 alone ([c601086](https://github.com/TitusKirch/skills/commit/c60108650f550a1e04416a691c15777c71456a79)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** settle the worker role and the resolved mode before the pair check ([1323d86](https://github.com/TitusKirch/skills/commit/1323d8638a820a3b4a0fd28232c8b23cb5839dc9)), closes [#346](https://github.com/TitusKirch/skills/issues/346)
* **refine-issue:** state that a post-push Decided block returns the issue ([4d76d31](https://github.com/TitusKirch/skills/commit/4d76d31bb733754e4d7401e7c3087f738765ff6e)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **release:** bind the sync push to the release repository and the planned commit ([4a11836](https://github.com/TitusKirch/skills/commit/4a11836ec386756021b131046a41948ed9fb1256)), closes [#309](https://github.com/TitusKirch/skills/issues/309)
* **release:** fetch after a promotion and read the tag of the package itself ([cb6a52b](https://github.com/TitusKirch/skills/commit/cb6a52b688c81948ec07cc567bb0f14fdef5bc25))
* **release:** keep the sync push to the confirmed update and print no remote URL ([610b9fa](https://github.com/TitusKirch/skills/commit/610b9fa33c74fb28bc7a1678ffa761fbebfbb7f7)), closes [#309](https://github.com/TitusKirch/skills/issues/309)
* **release:** look for shipped work in the release repository ([b71ee27](https://github.com/TitusKirch/skills/commit/b71ee27e25ec1df4319adb6b4e16cb4e9146ee7e))
* **release:** mark an issue shipped by the head its review accepted ([1384624](https://github.com/TitusKirch/skills/commit/138462493b038030dacbcfd3408a6876f498ba12))
* **release:** page the release history and bind release-me's title, body and forced version ([a7f415e](https://github.com/TitusKirch/skills/commit/a7f415ef689e22dd7be6023df6513465725142da)), closes [#308](https://github.com/TitusKirch/skills/issues/308)
* **release:** print the sync's own messages and refuse a remote with two push URLs ([882d046](https://github.com/TitusKirch/skills/commit/882d04610bac4baf547d10d21fb5c511a64f8b8c)), closes [#309](https://github.com/TitusKirch/skills/issues/309)
* **release:** read a package's release window by its own path ([2fcad93](https://github.com/TitusKirch/skills/commit/2fcad9386cc231b926cfb4f2ca51afcf2884071b))
* **release:** read release-me's PR, bump and changelog as release-me writes them ([515434f](https://github.com/TitusKirch/skills/commit/515434fdd85910ff85adb0c708a2a4a5471291e6)), closes [#308](https://github.com/TitusKirch/skills/issues/308)
* **release:** resolve release-me's initial-version and release-as from the top level ([af6f8be](https://github.com/TitusKirch/skills/commit/af6f8be042052d671b4cb9ee4a3f49d4fb509d99)), closes [#308](https://github.com/TitusKirch/skills/issues/308)
* **release:** ship an issue only by the pull request merged at its accepted head ([ca5138d](https://github.com/TitusKirch/skills/commit/ca5138d3547c61fe126231ae66ffff7c8564f409))
* **release:** wait for the merge itself and mark only issues whose commits shipped ([d7ab871](https://github.com/TitusKirch/skills/commit/d7ab87122899400a39d6dd10cb840b3313a0e3d2))
* **report-loop:** count a stop on giving an issue back as the implement loop's ([26c2270](https://github.com/TitusKirch/skills/commit/26c2270a6e778584925582c9b5f93154dee0983c))
* **report-loop:** count closes, verdicts, findings and runs as the loop records them ([3d0a713](https://github.com/TitusKirch/skills/commit/3d0a713434caf3539d82522f0371908a4603f19a)), closes [#336](https://github.com/TitusKirch/skills/issues/336)
* **report-loop:** count only finding lines, every observed run and loop participation by any record ([5118b36](https://github.com/TitusKirch/skills/commit/5118b369ffedcc400f72350b40c8ea6ae3bd4b16)), closes [#336](https://github.com/TitusKirch/skills/issues/336)
* **report-loop:** count prose findings as unclassified and skip fenced examples ([2843f3b](https://github.com/TitusKirch/skills/commit/2843f3bfe8050bda4e6a5415b5cde72c9541aabf)), closes [#336](https://github.com/TitusKirch/skills/issues/336)
* **report-loop:** end a findings record at the fence that closes it ([db948a0](https://github.com/TitusKirch/skills/commit/db948a03acef3d4821cb5b3f6cadd95473379bd5)), closes [#358](https://github.com/TitusKirch/skills/issues/358)
* **report-loop:** keep a GitHub label's events after a case-only rename ([b8e3749](https://github.com/TitusKirch/skills/commit/b8e374931b0bfa5d9c2a4943aa623483913c94bc))
* **report-loop:** keep a non-metadata opening parenthesis and end a fence with its list item ([18b3bb0](https://github.com/TitusKirch/skills/commit/18b3bb0a830e820500f542ade8b10835b0ecde35)), closes [#336](https://github.com/TitusKirch/skills/issues/336)
* **report-loop:** read a pre-rename local state as the key it became ([9f0854a](https://github.com/TitusKirch/skills/commit/9f0854a78570cb70a60dd16f3d6bcb9b2561042f)), closes [#349](https://github.com/TitusKirch/skills/issues/349)
* **report-loop:** read the opening line's explanation and fences opened on a list marker ([d0c4e63](https://github.com/TitusKirch/skills/commit/d0c4e6377ee058c54cf86d1d49ad7ad5c300cc08)), closes [#336](https://github.com/TitusKirch/skills/issues/336)
* **review-external-pr:** check every binding read's status and settle a fork first ([fad0957](https://github.com/TitusKirch/skills/commit/fad095779e6a6e81a65ea0401d09d5b726c4e486)), closes [#335](https://github.com/TitusKirch/skills/issues/335)
* **review-external-pr:** expect the tools the gate and its install run on ([32ec6a8](https://github.com/TitusKirch/skills/commit/32ec6a860a3bb3649a5438db75a06f0d5406149d))
* **review-external-pr:** keep unposted holds and bind loop pull requests like the loop ([3009b94](https://github.com/TitusKirch/skills/commit/3009b94c8264fde745cb143a320d3742b4549d7f)), closes [#335](https://github.com/TitusKirch/skills/issues/335)
* **review-external-pr:** require one clone for unattended runs and read a hold handoff ([2002140](https://github.com/TitusKirch/skills/commit/20021401fec16cc9d3311fe6b7ee341bf67f4c79)), closes [#335](https://github.com/TitusKirch/skills/issues/335)
* **review-external-pr:** tighten test clearance, hold persistence and routing ([95dfbee](https://github.com/TitusKirch/skills/commit/95dfbee574162fcd777c2553b801ea0810e19fd3)), closes [#335](https://github.com/TitusKirch/skills/issues/335)
* **review-issue-queue:** count a handed-back issue and a late result of this run as new work ([da5a660](https://github.com/TitusKirch/skills/commit/da5a660ed5551b42d08dcac69e02c140acbc1b60))
* **review-issue-queue:** look a merge request up in every state ([25d8404](https://github.com/TitusKirch/skills/commit/25d8404ec5604fd31bd1bc4a6fbf51f542ee4f02))
* **review-issue-queue:** record the head an authorized merge accepted ([eaa8f04](https://github.com/TitusKirch/skills/commit/eaa8f04330f006d174896d05b0d9b9d8b70a7a06))
* **review-issue-queue:** run again at once for a hand-off that arrived below the cap ([39ff865](https://github.com/TitusKirch/skills/commit/39ff8655769d98d96b8854f3cc363904d766a5e6))
* **review-issue-queue:** run again for a late CI result below the cap ([020dc16](https://github.com/TitusKirch/skills/commit/020dc16551f80b8d5598dc9a456ed37a3ba66147))
* **review-issue:** accept no request that was merged or closed ([3f21683](https://github.com/TitusKirch/skills/commit/3f2168331a46cc2ff915c65206ea9412a626357f))
* **review-issue:** count a checklist toggle on GitLab as a change of the description ([1a766e0](https://github.com/TitusKirch/skills/commit/1a766e0ae803436c5aa5a472016795383e6551d9))
* **review-issue:** count the CI timeout from the push and expect no approval where its label is off ([26d9b73](https://github.com/TitusKirch/skills/commit/26d9b73dcb6f6528cefbb37aca5efc6d75c31e47))
* **review-issue:** expect a workflow that only skipped the draft ([4d6ec57](https://github.com/TitusKirch/skills/commit/4d6ec570c2b8e5c7cde59f8426c5e97522f8d1e4))
* **review-issue:** find the approval after the claim removed its label ([a7395e6](https://github.com/TitusKirch/skills/commit/a7395e6f5a4c66540da9b228cc6ca2ef2d1e16ea)), closes [#362](https://github.com/TitusKirch/skills/issues/362)
* **review-issue:** finish the review of a head a merge app merged ([dd65761](https://github.com/TitusKirch/skills/commit/dd65761dfa82613a9c4059cfd9391d5e40586bff))
* **review-issue:** gate on the pinned Node and find a closed merge request ([3031968](https://github.com/TitusKirch/skills/commit/3031968658e7f01ef7b2289be84d1fc914baa2cc))
* **review-issue:** give a check without an Actions run its CI wait from its own start ([07b8077](https://github.com/TitusKirch/skills/commit/07b80776f7bd03c7d4c07c2a2d36c1dd5890757a))
* **review-issue:** give the gate its own tools and dependencies ([dea7b16](https://github.com/TitusKirch/skills/commit/dea7b16fdbbc5c4250993c6dc1c019b7ff658e45))
* **review-issue:** judge a merge request by its own pipeline only ([e46d8b0](https://github.com/TitusKirch/skills/commit/e46d8b0d1c6c9f17f1fa09ae74133ca9959be7cf))
* **review-issue:** judge a re-review against the last approved label ([9eaa447](https://github.com/TitusKirch/skills/commit/9eaa4475282100d88ae7d7eebd9c0637afb65c32))
* **review-issue:** judge CI by run and restore the review's dropped rules ([d5a6619](https://github.com/TitusKirch/skills/commit/d5a6619e62d768280711a138f20510f2e23fff22)), closes [#368](https://github.com/TitusKirch/skills/issues/368)
* **review-issue:** keep a cancelled run pending and report an unreadable timeline ([35fc441](https://github.com/TitusKirch/skills/commit/35fc441cd1f1552e8c2649ae3ae5ee3830b6b3f3)), closes [#368](https://github.com/TitusKirch/skills/issues/368)
* **review-issue:** keep a switched-off label apart from one named false ([f95e35b](https://github.com/TitusKirch/skills/commit/f95e35b967add9ad931fa48883c826b260a46c61)), closes [#362](https://github.com/TitusKirch/skills/issues/362)
* **review-issue:** look at the request before the hints and give the lease back ([a343963](https://github.com/TitusKirch/skills/commit/a34396370d3a108cd88f86aeb378adc63d103792))
* **review-issue:** mark ready and wait for CI on GitLab, and read every page ([785efef](https://github.com/TitusKirch/skills/commit/785efefcfd2b67386f90e594d32596880e89649a))
* **review-issue:** read a request without a state as unreadable, not closed ([5e34251](https://github.com/TitusKirch/skills/commit/5e34251fb745fbd774861823d357369677b1a8dd))
* **review-issue:** wait for a CI run to finish before it counts as green ([5d077ae](https://github.com/TitusKirch/skills/commit/5d077ae8d87eb5064607dc27a7b25f784648d730)), closes [#368](https://github.com/TitusKirch/skills/issues/368)
* **review-issue:** wait for a draft run that is still testing ([692df33](https://github.com/TitusKirch/skills/commit/692df3354a9cac3a113a3b5eee454f918e6d1672))
* **skills:** call the work-loop skills by their loop, not a work-* prefix ([61951fc](https://github.com/TitusKirch/skills/commit/61951fc4c196641b35e5e4457b1cf59a94c8658d)), closes [#350](https://github.com/TitusKirch/skills/issues/350)
* **skills:** copy no directory whole that stands in for a tracked link ([37d6253](https://github.com/TitusKirch/skills/commit/37d625397a216223eb9e98ca399cbb6be4a3fca8))
* **skills:** count a package missing from the offline store as unavailable ([a046db6](https://github.com/TitusKirch/skills/commit/a046db6c056dbe40f34fee88d3a652d94b7bed80))
* **skills:** count only the current approval key in the widened-gate eval ([2cc6391](https://github.com/TitusKirch/skills/commit/2cc6391202533b954a4d1de8058911d299c94476)), closes [#349](https://github.com/TitusKirch/skills/issues/349)
* **skills:** cover config errors, confirmed states and early escalations in the unit result ([9f5d7a9](https://github.com/TitusKirch/skills/commit/9f5d7a9ba3fa548fc68dc11674886074b9ef1df3)), closes [#324](https://github.com/TitusKirch/skills/issues/324)
* **skills:** end a shared-branch wait with its stale window ([ee04a69](https://github.com/TitusKirch/skills/commit/ee04a690bbb86f53ae1ec90f7c5f2a44320537f8)), closes [#353](https://github.com/TitusKirch/skills/issues/353)
* **skills:** expect the Node version the checked commit pins in the gate recipe ([a8bf7aa](https://github.com/TitusKirch/skills/commit/a8bf7aa32d7b05b8a7509b8406fe184640e2514f))
* **skills:** have the gate recipe name the pinned Node version, not parse it ([e6fe34c](https://github.com/TitusKirch/skills/commit/e6fe34c3a53d5aab021b903eda31cdbfef9cca39))
* **skills:** index the files of a nested repository in the verification runner ([38edf68](https://github.com/TitusKirch/skills/commit/38edf68b495f76c71ea7a7dd3aa6884d52c0bd17)), closes [#354](https://github.com/TitusKirch/skills/issues/354)
* **skills:** install again before the gate when a dependency declaration changed ([cc426a5](https://github.com/TitusKirch/skills/commit/cc426a5c825f752aaee217ee38b6d6d6abbf7b02))
* **skills:** install again in the gate where the lockfile changed ([7769a06](https://github.com/TitusKirch/skills/commit/7769a06f10615c3c898dc5a8ee41b359aa826a11))
* **skills:** keep an explicit attended false without jq, and hold unasked outward actions ([f89e252](https://github.com/TitusKirch/skills/commit/f89e25258b77137b88e47221e0a825b1e04eaa89)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **skills:** keep both drains in the coordinating clone and narrow the lease claim ([a9b6094](https://github.com/TitusKirch/skills/commit/a9b6094a5561914bcfcfc662a0387d6c249c25bc)), closes [#331](https://github.com/TitusKirch/skills/issues/331)
* **skills:** keep committed decisions and the clone's profile across config layers ([961c9da](https://github.com/TitusKirch/skills/commit/961c9dade0e0cee7572627d0f26b6d00f2e99873)), closes [#343](https://github.com/TitusKirch/skills/issues/343)
* **skills:** keep the gate lock's path short enough for a long branch name ([d6f1ecf](https://github.com/TitusKirch/skills/commit/d6f1ecf49b087a2606067d38dfdc32be1667a08d)), closes [#353](https://github.com/TitusKirch/skills/issues/353)
* **skills:** keep the port of an HTTPS origin when the forge host is derived from it ([6676e00](https://github.com/TitusKirch/skills/commit/6676e00477a94b1158d2ba229f0abdc5c2b642e3))
* **skills:** keep the verification runner from fetching into a partial clone ([ce0a5e1](https://github.com/TitusKirch/skills/commit/ce0a5e167374b00c1845d1dd4ffa913841d64f75)), closes [#354](https://github.com/TitusKirch/skills/issues/354)
* **skills:** keep what a nested repository ignores out of the verification runner ([bb1cf16](https://github.com/TitusKirch/skills/commit/bb1cf16a5a2761292f00f6d2bf12a529a2ed8634))
* **skills:** key the shared-branch gate lock by the exact branch name ([992b91a](https://github.com/TitusKirch/skills/commit/992b91a9f43fd403320fe65bc76cce29ae0b4378)), closes [#353](https://github.com/TitusKirch/skills/issues/353)
* **skills:** let the gate runner take a spaced version and an umlaut ([61684f2](https://github.com/TitusKirch/skills/commit/61684f2c8e5df6ee1731a01f82b2acd7322e8c9b))
* **skills:** lock the detected Cargo gate only where Cargo.lock is committed ([43ad1bd](https://github.com/TitusKirch/skills/commit/43ad1bd9cb9aa0e5759c78b84aba1196da25bbed))
* **skills:** name a file or command the gate runner lacks instead of judging without it ([2ae6f9f](https://github.com/TitusKirch/skills/commit/2ae6f9fdd4ded698b9b99d35b8b7c653cb964ee5))
* **skills:** name one coordinating clone as the work loops' supported topology ([e200e3f](https://github.com/TitusKirch/skills/commit/e200e3f1b0423e06574613a3ef33b6da7d0e0220)), closes [#331](https://github.com/TitusKirch/skills/issues/331)
* **skills:** name the incomplete refs when the verification runner has no source ([519fd61](https://github.com/TitusKirch/skills/commit/519fd6155b45bcd41869cf31a31eb340fa7edabb)), closes [#354](https://github.com/TitusKirch/skills/issues/354)
* **skills:** name the ref whose history the verification runner cannot carry ([8263756](https://github.com/TitusKirch/skills/commit/8263756d743ea7e4831e854fa2f7b154856d2372)), closes [#354](https://github.com/TitusKirch/skills/issues/354)
* **skills:** print the full path of every script a run is told to call ([1e8d192](https://github.com/TitusKirch/skills/commit/1e8d192e02153eb1fe713ad0da59b7665f9612f7))
* **skills:** read the lock window through the resolver, also where jq writes CRLF ([fcb5cab](https://github.com/TitusKirch/skills/commit/fcb5cabb06f0d3baeef7347bb4c4f202ae076aee))
* **skills:** refuse a verifyRefs that is not a list before the gate runs ([3a9f22e](https://github.com/TitusKirch/skills/commit/3a9f22e31ab6c448c84bdf8fe9742f6de6683cf1)), closes [#366](https://github.com/TitusKirch/skills/issues/366)
* **skills:** refuse a version that goes on after the expected number ([a1aa3b1](https://github.com/TitusKirch/skills/commit/a1aa3b17fba7a893fd5136475c48ffce416c37d5))
* **skills:** refuse array children in private layers and compare the selected profile ([d8a92eb](https://github.com/TitusKirch/skills/commit/d8a92eb15148e4a498029f0690a8b210cfd32323)), closes [#343](https://github.com/TitusKirch/skills/issues/343)
* **skills:** refuse children under a private $schema and an empty-named private key ([6abc903](https://github.com/TitusKirch/skills/commit/6abc9034aa2fd14f3b85117be732541a9b0af1c1)), closes [#343](https://github.com/TitusKirch/skills/issues/343)
* **skills:** reject a skill keyed under its old name in the config ([d894ace](https://github.com/TitusKirch/skills/commit/d894aceaae271a6a1592ce7f47d52cb67cb053f0)), closes [#350](https://github.com/TitusKirch/skills/issues/350)
* **skills:** report a lock that cannot be written or removed as an error ([f3af5da](https://github.com/TitusKirch/skills/commit/f3af5daa64795910eb189fe2b169c09a96047385))
* **skills:** report a refinement's confirmed approval record in the unit result ([c9db907](https://github.com/TitusKirch/skills/commit/c9db9071fd84e7d4683deda2e4ec9c33d9b658d0)), closes [#324](https://github.com/TitusKirch/skills/issues/324)
* **skills:** say that a profile named explicitly must exist, also without a config ([257eb19](https://github.com/TitusKirch/skills/commit/257eb1958f4fab0478f9315f0ec1c764a94050ee))
* **skills:** stop on a named profile without a config and read a CRLF jq ([bb0e1c4](https://github.com/TitusKirch/skills/commit/bb0e1c472979e3084ff276e787ea605170e2d8db))
* **skills:** tighten the unit result's outcome, round and validity rules ([b9fa51c](https://github.com/TitusKirch/skills/commit/b9fa51cc2987964056bfca9f83079dc556b0fafd)), closes [#324](https://github.com/TitusKirch/skills/issues/324)
* **skills:** use the renamed state keys in local recipes and evals ([f5868aa](https://github.com/TitusKirch/skills/commit/f5868aa3501e059fc103656b2355e15cfb69f633)), closes [#349](https://github.com/TitusKirch/skills/issues/349)
* **skills:** verify a whole snapshot and keep annotated tags in the runner ([52b33e2](https://github.com/TitusKirch/skills/commit/52b33e2c2b597254f0e7e67ff69fdbe9db1b5159))
* **supervise-repo:** bind the close approval to the Linear workspace ([1397ef8](https://github.com/TitusKirch/skills/commit/1397ef8f178e228544d4400040ab4149ed8f206c))
* **supervise-repo:** compare the Linear workspace only for a Linear close ([7b4b3c2](https://github.com/TitusKirch/skills/commit/7b4b3c2fad649d4692cff76c98e1c6181d7beac1))
* **supervise-repo:** keep upkeep local behind any commit the pass did not make ([7e1d336](https://github.com/TitusKirch/skills/commit/7e1d3363cd2ce09d6222090e70fb8c94d2c8c700)), closes [#363](https://github.com/TitusKirch/skills/issues/363)
* **supervise-repo:** push only the gated upkeep commit and lock the tree for it ([982da18](https://github.com/TitusKirch/skills/commit/982da18d5995138fa8dea2ede6d1440dfb8b8724)), closes [#363](https://github.com/TitusKirch/skills/issues/363)
* **sync-template:** apply only from one capture, prove what is already in ([0682e0d](https://github.com/TitusKirch/skills/commit/0682e0d64393cc55b7040f8e37b9cf658aef3536)), closes [#339](https://github.com/TitusKirch/skills/issues/339)
* **sync-template:** apply only what the preview showed, on a supported Git ([942a510](https://github.com/TitusKirch/skills/commit/942a510d113ab03b709b3fbb488bbd1a82920230)), closes [#339](https://github.com/TitusKirch/skills/issues/339)
* **sync-template:** compare whole entries, never merge a link ([7295058](https://github.com/TitusKirch/skills/commit/7295058b924f8d8ccb13e97e4ebbf11209d485ba)), closes [#339](https://github.com/TitusKirch/skills/issues/339)
* **sync-template:** create the directory a nested merge writes to ([95d8fdb](https://github.com/TitusKirch/skills/commit/95d8fdb67a761872a0df3a7cb30e4a6bb87409e6))
* **sync-template:** find a left marker by a length only the merge writes ([66a4e5b](https://github.com/TitusKirch/skills/commit/66a4e5be2885deca583b5a8eb5c1e706d88408f4))
* **sync-template:** print the three-way merge once ([1e4065e](https://github.com/TitusKirch/skills/commit/1e4065e92bed79d3e4dba25132371048366a7b98))
* **sync-template:** replace a file by rename and keep its current permissions ([bcb5434](https://github.com/TitusKirch/skills/commit/bcb543471f75b52ca5290b294ad8d8f1292f6788)), closes [#339](https://github.com/TitusKirch/skills/issues/339)
* **sync-template:** stop on a failed fetch and on a lone separator line ([8f81840](https://github.com/TitusKirch/skills/commit/8f81840f10aa1c8ff64bfbd1a0266126228a8c6c))
* **sync-template:** write nothing through a linked parent, keep a file's access bits ([c3c96ae](https://github.com/TitusKirch/skills/commit/c3c96aea8e7188b78a296d74166855d015a0c86b)), closes [#339](https://github.com/TitusKirch/skills/issues/339)
* **tituskirch-skills-config:** accept an IPv6 origin and keep the preview port in range ([bea469d](https://github.com/TitusKirch/skills/commit/bea469d70ff2ca4f8ee2c56c5ece8b7d2faadd07)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **tituskirch-skills-config:** name featuresOffered among the root keys ([e2fd266](https://github.com/TitusKirch/skills/commit/e2fd266ddf5b00cd5cf3e70fcc04ad3d4d3f0687)), closes [#341](https://github.com/TitusKirch/skills/issues/341)
* **tituskirch-skills-config:** refuse a preview origin whose host only looks like an IPv4 address ([11b371a](https://github.com/TitusKirch/skills/commit/11b371a73ecf9ce65184b81825870d08b61b0960)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **tldr:** list the commits made since the scope started ([b6ddef5](https://github.com/TitusKirch/skills/commit/b6ddef5f50e8115c48e777b2843cefeb7bec7cca))
* **triage-inbox:** bind and write assessments only where it is safe ([c3a8fdc](https://github.com/TitusKirch/skills/commit/c3a8fdcb8f9eb4b58f0c9b4a28b685c47d3b4562)), closes [#332](https://github.com/TitusKirch/skills/issues/332)
* **triage-inbox:** bind posting to the Linear workspace and skip refinement states ([4eccf25](https://github.com/TitusKirch/skills/commit/4eccf25b5234fc7375fc94e17a707434cb827da8))
* **triage-inbox:** compare GitHub's lifecycle labels without case ([d987f50](https://github.com/TitusKirch/skills/commit/d987f5054e2d1cc7fdd18a67efc21568c5e7c069))
* **triage-inbox:** end the walk at an issue that cannot be read ([dd0fa1d](https://github.com/TitusKirch/skills/commit/dd0fa1d0dd3317ff68b6fe84ef67f436b0ceb720))
* **triage-inbox:** read every note and page, and anchor only committed text ([4f6f1a0](https://github.com/TitusKirch/skills/commit/4f6f1a01d9f6bb18e2b68bae02f840b907783c75)), closes [#332](https://github.com/TitusKirch/skills/issues/332)
* **triage-inbox:** read GitLab's edit notes in the forms its API returns ([d838599](https://github.com/TitusKirch/skills/commit/d8385998ab2cfdc7a61c2eb58d696c5636140778)), closes [#332](https://github.com/TitusKirch/skills/issues/332)
* **triage-inbox:** replace only its own entries and bind revisions to edits ([baef4bf](https://github.com/TitusKirch/skills/commit/baef4bf915b18a7534e8e6dcc5c043224725e9cb)), closes [#332](https://github.com/TitusKirch/skills/issues/332)
* **triage-inbox:** take an issue once per walk and read every GitLab note ([a219324](https://github.com/TitusKirch/skills/commit/a219324f481255a4146e0a7a7fa779a1cd104fa4))
* **update-deps:** ask before writing on a bare request to update ([3f2df82](https://github.com/TitusKirch/skills/commit/3f2df82c3b54a14ac26818876326848dd1610d2c))
* **update-deps:** deny a skill package only when all of it overlaps ([071f561](https://github.com/TitusKirch/skills/commit/071f5616546472ea6b095bb4e0fee5e5bd1501aa)), closes [#307](https://github.com/TitusKirch/skills/issues/307)
* **update-deps:** establish approval support by the pnpm version ([f1c80f0](https://github.com/TitusKirch/skills/commit/f1c80f048ad3801fa368ecb92893b472fb3534ae)), closes [#307](https://github.com/TitusKirch/skills/issues/307)
* **update-deps:** hold a Go patch run to patches and rebuild a workspace vendor tree ([6c18407](https://github.com/TitusKirch/skills/commit/6c18407cac5896152a020c283fa9fc6310499f61))
* **update-deps:** hold a patch run on actions, images and GitLab refs to patches ([6cfb7b6](https://github.com/TitusKirch/skills/commit/6cfb7b60724527121d565ccad5605437231a8175))
* **update-deps:** hold Go with an edited vendor tree and Cargo without a lock ([f7cbd7d](https://github.com/TitusKirch/skills/commit/f7cbd7d42231dd461191e9c62ea367412b6fec39))
* **update-deps:** keep a minor run inside the major and the Go minimum ([7a8eb63](https://github.com/TitusKirch/skills/commit/7a8eb633f29465bf57badc1fff1d9b2b58ce7aff))
* **update-deps:** keep an approved x-range and update declared Go tools ([6cda28f](https://github.com/TitusKirch/skills/commit/6cda28f868ca8827cf411fee4226c5a7597dc0c1))
* **update-deps:** keep Go and Composer updates inside the requested range ([e724930](https://github.com/TitusKirch/skills/commit/e72493052cc14040a0ff8c77e378c085b3c54214))
* **update-deps:** leave the declared constraint alone in a patch run ([92a6d4a](https://github.com/TitusKirch/skills/commit/92a6d4aa409b5cf3ce24d22e2a76bdc7ccd743a5))
* **update-deps:** name the approved majors and update what Go tests import ([5baaa39](https://github.com/TitusKirch/skills/commit/5baaa3972661f6c57277202dea46232b2d779bdb))
* **update-deps:** rebuild a member's own Go vendor tree under a go.work ([279a50e](https://github.com/TitusKirch/skills/commit/279a50e6c5c46ac86f06fcef82d1362343270a11))
* **update-deps:** rebuild only a tracked vendor tree and see ignored files in it ([0f75e68](https://github.com/TitusKirch/skills/commit/0f75e68eccc64a91ff45dc46bc96358912056a3e))
* **validate-skills:** install the validator outside the project's .venv ([caac62b](https://github.com/TitusKirch/skills/commit/caac62b49d3be06cfb3bbac13e20c7b3e91d5f24))
* **validate-skills:** read the version from the Python that validated ([fec4f04](https://github.com/TitusKirch/skills/commit/fec4f04cd3900b89bed1f7c1c702e974e98ed113))
* **work-implement-queue:** confirm a launched worker's result and start it as hc needs ([e7d217c](https://github.com/TitusKirch/skills/commit/e7d217c09fc9ad6f2399539b8ffb8e96d77cdb1a)), closes [#323](https://github.com/TitusKirch/skills/issues/323)
* **work-implement-queue:** say that store commits stay on the shared branch after brief changed ([8d84199](https://github.com/TitusKirch/skills/commit/8d8419900255a530eda3183ec5d8b836284d2bad)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement-queue:** say where a brief-changed worker keeps its work ([2ff28b0](https://github.com/TitusKirch/skills/commit/2ff28b0ee5df0d19953621edd84070d38210ee66)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement:** claim an answered blocked issue on an explicit re-run ([505c3f9](https://github.com/TitusKirch/skills/commit/505c3f9bb8a0493a265c6e9d6d046f510e1e8d71)), closes [#328](https://github.com/TitusKirch/skills/issues/328)
* **work-implement:** classify store commits through git's own path match ([1aaed3c](https://github.com/TitusKirch/skills/commit/1aaed3c7f9f2cd8604b01b1ebe0c150461d8453c)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement:** close a brief's code fence only on its own opening fence ([ef85d40](https://github.com/TitusKirch/skills/commit/ef85d403dbf4ea45c2d408703d2231b45ef7cfa5)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **work-implement:** count an Implement: hard entry wherever a line starts with it ([f55f68f](https://github.com/TitusKirch/skills/commit/f55f68fb0abd12f7292c39ed2cd6333d4109a09a)), closes [#322](https://github.com/TitusKirch/skills/issues/322)
* **work-implement:** keep a stopped run's work out of a sibling's push and reuse its branch ([196c62d](https://github.com/TitusKirch/skills/commit/196c62d1a4561e182586a332c5e9b870d493ae41)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement:** never let a comment's language shield it from the self-check ([44e3170](https://github.com/TitusKirch/skills/commit/44e3170c2faa743ffe878c07b8b689686afff70f)), closes [#329](https://github.com/TitusKirch/skills/issues/329)
* **work-implement:** pick the kept tree before locking and keep store commits on the branch ([5154765](https://github.com/TitusKirch/skills/commit/5154765cbb130296ce3f38d5983ced01f7f3462d)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-implement:** read a blocked re-run's approval and return brief changed to the queue ([533861d](https://github.com/TitusKirch/skills/commit/533861d75541c94b963bdbba9f43307b57edc8f2)), closes [#328](https://github.com/TitusKirch/skills/issues/328)
* **work-implement:** read GitLab's string labels in the selection partition ([d09ba74](https://github.com/TitusKirch/skills/commit/d09ba7465012a02f8613e174ffafc1328d3c735a)), closes [#321](https://github.com/TitusKirch/skills/issues/321)
* **work-implement:** send a brief-changed stop after a blocked re-run back to the queue ([32aea24](https://github.com/TitusKirch/skills/commit/32aea2403829f2d7df08bb19a2348cdb0882e4ce)), closes [#328](https://github.com/TitusKirch/skills/issues/328)
* **work-implement:** stop the keep recipe before the branch moves ([ace57c5](https://github.com/TitusKirch/skills/commit/ace57c56143bed02582f3b9ad4c776f2a5ca46e2)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review-queue:** hold a null head to the verdict and check the profile without jq ([9132801](https://github.com/TitusKirch/skills/commit/913280145c4766c80db2e2eef0b353e659b883e9)), closes [#323](https://github.com/TitusKirch/skills/issues/323)
* **work-review:** bind an issue's range to its commit footer, not the body ([bac8723](https://github.com/TitusKirch/skills/commit/bac87235095875305e10c8b3c6eb61bab38c6b05)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** bind an issue's range to its reference line, not a mention ([5ca09a4](https://github.com/TitusKirch/skills/commit/5ca09a4e117ae6cd407907435dc33f76dae28a21)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** classify severe harm before the requirement it also breaks ([595203b](https://github.com/TitusKirch/skills/commit/595203bfcaed6895571593164696ea8a54b98ce7)), closes [#325](https://github.com/TitusKirch/skills/issues/325)
* **work-review:** find the issue head by the tracker's reference, store transitions left out ([2e4d00b](https://github.com/TitusKirch/skills/commit/2e4d00b99fdd4a7905a8097a8900714d9937b39d)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** judge a post-push Decided block by the brief record and review confirmation rounds ([e20c2be](https://github.com/TitusKirch/skills/commit/e20c2be4f9b4991cc96ad7f7c8b8fe7ac1ecff41)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** keep a late CI pickup from overriding a person or the cap ([8fae2f2](https://github.com/TitusKirch/skills/commit/8fae2f2563f2d0f49d6b674c714821b359b2bb78)), closes [#333](https://github.com/TitusKirch/skills/issues/333)
* **work-review:** keep a maintainer's entries and report a ticked hint's return ([a40deb1](https://github.com/TitusKirch/skills/commit/a40deb1977af7998aa34271e9df90918b8537ec1)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** keep every duplicate hint entry and report it for a human ([2540f03](https://github.com/TitusKirch/skills/commit/2540f03a52d450d6b21fbd97554bd75cf69bb81d)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** keep the issue head apart from the shared tip the gate runs on ([09aa57a](https://github.com/TitusKirch/skills/commit/09aa57acc4c1ddc6a40cb8b4b660f159deb57276)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** match tier paths as a set, submodule revisions included ([6bfdc4b](https://github.com/TitusKirch/skills/commit/6bfdc4bfab775ea0bcdf82569461590908bb8f9e)), closes [#310](https://github.com/TitusKirch/skills/issues/310)
* **work-review:** name a duplicate hint where onDone sends the hint list ([7c8cf8a](https://github.com/TitusKirch/skills/commit/7c8cf8ad839cf9ea7e94ab319fe217487ae78c4e)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** never accept a change on a narrowed gate ([67891dc](https://github.com/TitusKirch/skills/commit/67891dc0dad368f1ce537d0e2b069e08b5149d55)), closes [#310](https://github.com/TitusKirch/skills/issues/310)
* **work-review:** read the round counts before any verdict and pick the right baseline ([fbc217b](https://github.com/TitusKirch/skills/commit/fbc217bb9f88b81f09f722e3eb869c9a3b7ba2b5)), closes [#327](https://github.com/TitusKirch/skills/issues/327)
* **work-review:** read the whole diff when sizing the gate, whatever diff.relative says ([5078a13](https://github.com/TitusKirch/skills/commit/5078a13e3ca9d1027ce0da27915c9e9b15187e16)), closes [#310](https://github.com/TitusKirch/skills/issues/310)
* **work-review:** recheck a late CI pickup before writing and match the configured escalation ([b2d312e](https://github.com/TitusKirch/skills/commit/b2d312e0d63cb307ae48b1e30ceee23c6b7bbc8d)), closes [#333](https://github.com/TitusKirch/skills/issues/333)
* **work-review:** route a duplicate hint as routed and count each checkbox entry ([af06ec3](https://github.com/TitusKirch/skills/commit/af06ec37ca015fbfa01133537beb9861b4c9e30a)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** route hints race-free, from the committed config, before done ([f494320](https://github.com/TitusKirch/skills/commit/f49432070335fabec8126e2060556f8794921630)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** send a post-push Decided block back even when the head meets it ([a671ffb](https://github.com/TitusKirch/skills/commit/a671ffb38904dea4b31bbabe76f6d4e73c595e46)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **work-review:** settle hint routing on failed reads, leftover duplicates and body entries ([12230c7](https://github.com/TitusKirch/skills/commit/12230c748b56ca32d1ad35eab7afb569ad5977c8)), closes [#326](https://github.com/TitusKirch/skills/issues/326)
* **work-review:** update a crashed retry's report when the verdict has more to say ([8cd81e4](https://github.com/TitusKirch/skills/commit/8cd81e438dc5ed26816bd7575d0c70ec3aa4e2ad)), closes [#327](https://github.com/TitusKirch/skills/issues/327)
* **work-review:** write the verdict on the tip the gate ran on, red included ([00ae58e](https://github.com/TitusKirch/skills/commit/00ae58ec5ae13823741ad45dcc042d87cba3d455)), closes [#319](https://github.com/TitusKirch/skills/issues/319)
* **write-adr:** hand out no id from a shallow clone ([7a9c336](https://github.com/TitusKirch/skills/commit/7a9c336b218e6872266a7e9c1b3e2ea4b9b61500))
* **write-adr:** hand out no id while a migration is interrupted ([58c37b2](https://github.com/TitusKirch/skills/commit/58c37b24332f909822ac6f5506a4549b11008121))
* **write-agent-instructions:** ask by name before a pointer replaces uncommitted text ([b9b24fd](https://github.com/TitusKirch/skills/commit/b9b24fd0269cfe8b8fc45991099b55e604285019))
* **write-agent-instructions:** ask by name before deleting text no commit holds ([0a5d868](https://github.com/TitusKirch/skills/commit/0a5d86836293909a1ec2ac7b21efe467fd7e2af0))
* **write-agent-instructions:** name the Cursor rules in the migration report ([035aa3f](https://github.com/TitusKirch/skills/commit/035aa3f406e78017febf3c616b4b04b5b7155f43))
* **write-agent-instructions:** take the inventory of the whole repo from any directory ([2fc81be](https://github.com/TitusKirch/skills/commit/2fc81bedabe2f55e46298fbd92ef78ae5ea10f23))
* **write-agent-instructions:** write the pointer relative to the file that holds it ([ae94b1b](https://github.com/TitusKirch/skills/commit/ae94b1be993668b5fc9f54c702f502818438e06c))
* **write-contributing:** keep looking where package.json names no manager ([3d6471c](https://github.com/TitusKirch/skills/commit/3d6471c7caf723679e9075bb1a0530cdacf9ed95))
* **write-contributing:** run the gate with the manager of its own manifest ([e55c6ac](https://github.com/TitusKirch/skills/commit/e55c6acc001d38a79ede4d0dbd4f6d63dae1fccc))
* **write-contributing:** take a Cargo repo's gate from CI ([7978d98](https://github.com/TitusKirch/skills/commit/7978d98aadbe8721cfb16ea43135fa9ae5167159))
* **write-devcontainer:** add a missing jq and name an unchecked route ([22f5a3c](https://github.com/TitusKirch/skills/commit/22f5a3c0f6988613a8fbde74d0dafe0835dc3be6))
* **write-devcontainer:** confirm before the install reaches the host's node_modules ([7335b6f](https://github.com/TitusKirch/skills/commit/7335b6f718e0aeb7bbf8b87a8dd85f4efdbc5273))
* **write-devcontainer:** install jq in the scaffolded container ([1b9ff2f](https://github.com/TitusKirch/skills/commit/1b9ff2f069eedd7ada52147b2d82c1730bfa6fad))
* **write-devcontainer:** isolate the probe's compose project and diagnose one option at a time ([2bef122](https://github.com/TitusKirch/skills/commit/2bef122c92c3bc5fd131436bf86f1eb3e91c900a)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-devcontainer:** keep the origin's local port and read the queue's effective concurrency ([6a1a281](https://github.com/TitusKirch/skills/commit/6a1a2812d8367aea5c981deb9a35fab24f3de863)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **write-devcontainer:** keep the probe off shared data and check what it diagnoses and amends ([ce03adc](https://github.com/TitusKirch/skills/commit/ce03adc396fda6f2e3497b2526ea15e666b2b6ff)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-devcontainer:** probe a fresh container with the configured gate ([c826e4f](https://github.com/TitusKirch/skills/commit/c826e4f0d9b43941a143a2f8f475900a0f663c42)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-devcontainer:** probe the working tree the container installed ([546e3cf](https://github.com/TitusKirch/skills/commit/546e3cf7cac29954b64c183ae6e8c71cb6d92889))
* **write-devcontainer:** probe what the container installed for workspace members ([6de1bf6](https://github.com/TitusKirch/skills/commit/6de1bf6e6de6681318331fd1f53b2cbe0a16d3a9))
* **write-devcontainer:** reach the fixture's own app at the origin each preview case hands a client ([b6d90c4](https://github.com/TitusKirch/skills/commit/b6d90c47e723026304ee7f3960a69973d5b31688)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **write-devcontainer:** read every mount of what the probe would start ([f9f5f52](https://github.com/TitusKirch/skills/commit/f9f5f522760010882c6118e308f45071e3276bc5)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-devcontainer:** read mount strings, login volumes and the configuration as up will ([299f950](https://github.com/TitusKirch/skills/commit/299f95067c7569153b4ea16b6bdc1f651190ef70)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-devcontainer:** show a client reaching the app under a local and a remote profile ([7672007](https://github.com/TitusKirch/skills/commit/7672007f68ed3e98db7ece42a92897f98dc4ca7e)), closes [#342](https://github.com/TitusKirch/skills/issues/342)
* **write-devcontainer:** start the probe only on an allowlist of mounts ([c583142](https://github.com/TitusKirch/skills/commit/c58314215a49d110aa63ea00ad1749e8649ac013)), closes [#338](https://github.com/TitusKirch/skills/issues/338)
* **write-docs:** ask before a renumbering changes a published URL ([a9d45fd](https://github.com/TitusKirch/skills/commit/a9d45fd7aa5020eb1e8952b81d15362334383d83))
* **write-docs:** ask before every rename to the house form again ([af26e54](https://github.com/TitusKirch/skills/commit/af26e542b4e8dada5664c1488bb2049f9c6f1c47))
* **write-docs:** never call an unknown frontmatter key auto-removed ([464690b](https://github.com/TitusKirch/skills/commit/464690b7d2173bb9f9aa2af23b25c2d0ee9c6ad7))
* **write-gitignore:** keep each migration's backup apart and see tracked files ([87122c9](https://github.com/TitusKirch/skills/commit/87122c9160ae7c1f007c3627d48ce9c90e514127))
* **write-gitignore:** list ignored files one by one in the snapshot ([d79a9aa](https://github.com/TitusKirch/skills/commit/d79a9aabad266d8cd9dce7a3012de54000560993))
* **write-gitignore:** pre-approve mktemp for a directory only ([60160ea](https://github.com/TitusKirch/skills/commit/60160ea618ee4171549d152b6da0339cae75c9d7))
* **write-gitignore:** take the first snapshots before a migration writes ([c9a9b8b](https://github.com/TitusKirch/skills/commit/c9a9b8bc76eb7a252d9470096c55b26dc9641994))
* **write-gitignore:** write a migration with init ([73f3ecf](https://github.com/TitusKirch/skills/commit/73f3ecf8550a4dec1227410e693ed7a017e72a36))
* **write-gitignore:** write an adoption with the stacks a human confirmed ([1e2ff86](https://github.com/TitusKirch/skills/commit/1e2ff8655b41e38dc695df103dab450f8d10b470))
* **write-readme:** hold an unattended write unless a checkout gives the readme back byte for byte ([99ae084](https://github.com/TitusKirch/skills/commit/99ae0846af83fcb382dec202b0ef8849dccb6416)), closes [#317](https://github.com/TitusKirch/skills/issues/317)
* **write-readme:** write unattended only where git can restore the readme ([726041c](https://github.com/TitusKirch/skills/commit/726041c69a94a3b9f0a83c106a68097a4dc68b67)), closes [#317](https://github.com/TitusKirch/skills/issues/317)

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
