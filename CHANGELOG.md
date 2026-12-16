# Changelog

## [0.3.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.2.0...vikha-v0.3.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* **VK-49:** install a copy from a release link and update it from settings
* **VK-49:** nothing is required: a copy keeps running as it is. To get the update button, add COMPOSE_PROFILES=updater, VIKHA_FOLDER=<the copy's absolute path> and VIKHA_UPDATER_URL=http://updater:8090 to its .env and a random secrets/updater_secret (deploy/README.md, The updater).

### Features

* **#52:** the tasks live on the github board and are pulled into a local copy ([76b5763](https://github.com/CodeStreamly/Vikha/commit/76b5763cbb8fa79c1065ad93f21ea0a9d2f2a387)), closes [#52](https://github.com/CodeStreamly/Vikha/issues/52)
* **VK-1:** take design system 1797030308-4aa2 ([a4c0497](https://github.com/CodeStreamly/Vikha/commit/a4c049743e193296554cf9c0a2cfb6ed4678c023))
* **VK-1:** take design system 1797067762-7094 ([5d5cbf0](https://github.com/CodeStreamly/Vikha/commit/5d5cbf00387fced8b49f8dcd92d5b84a356ad15f))
* **VK-1:** take design system 1797067762-7094 ([b2e8814](https://github.com/CodeStreamly/Vikha/commit/b2e88144e7cbd3b00f7128634d3f5496e6add98e))
* **VK-49:** install a copy from a release link and update it from settings ([c409209](https://github.com/CodeStreamly/Vikha/commit/c40920964a6617a676afd4254c1ca821c7eb627d))
* **VK-49:** install a copy from a release link and update it from settings ([f81803d](https://github.com/CodeStreamly/Vikha/commit/f81803d2dd0b823c3968549f13c160c14599c49f))
* **VK-67:** design system 1797353887-c20e from its repository; worktrees reach the main workspace ([893e508](https://github.com/CodeStreamly/Vikha/commit/893e508d51e23406f5d6b55fa8ad0a12f270c484))
* **VK-67:** design system 1797353887-c20e from the design repository ([324d789](https://github.com/CodeStreamly/Vikha/commit/324d7894d69fccea9b5df84be67cb4fe188bb1c4))


### Bug Fixes

* a commit refused after a cd and a semicolon says how to chain it ([853b35a](https://github.com/CodeStreamly/Vikha/commit/853b35a7707a798ef46c8b9cfa0d7a0752266e2c))
* **hooks:** guard fixes reviewed and recorded; plugin work leaves the project's tasks ([e8ed033](https://github.com/CodeStreamly/Vikha/commit/e8ed03382bc9c294794def73c44f8f42c6c5fd15))
* shell guard follows env -S and -C; git -C out of the repository is refused ([6fa583b](https://github.com/CodeStreamly/Vikha/commit/6fa583b13997e942c4d3654994c5abd78ac7f738))
* shell guard follows wrappers past nice and --; VK-49 install by link, update in Settings ([6237c09](https://github.com/CodeStreamly/Vikha/commit/6237c093cb9562f6a6c997f17075b4b8a9f9358f))
* shell guard models wrapper option values and case openers; a design gap is a [@known](https://github.com/known)Issue ([4e5fe13](https://github.com/CodeStreamly/Vikha/commit/4e5fe13dfd765f08976a2aa1de1339bab879ba52))
* shell guard reads a wrapper's options past their values ([aa9e787](https://github.com/CodeStreamly/Vikha/commit/aa9e7870170a0a7355eb4819a3f1e8920aa15b5b))
* shell guard reads case patterns as patterns; sudo -e/-s/-i and sudoedit refused ([7ad94cf](https://github.com/CodeStreamly/Vikha/commit/7ad94cfc8ff0f32ed04e7489d1cfbacaf987028f))
* shell guard walks the whole wrapper chain; a wrapper option next to a protected file is refused ([67259c5](https://github.com/CodeStreamly/Vikha/commit/67259c5376328c34554e85469f009933cf258436))
* the task gate names an item held by old metadata; sudo -D/-R refused like env -C ([6819d52](https://github.com/CodeStreamly/Vikha/commit/6819d5234c1b4850c2b4849165c545998d5b3e3a))
* **VK-1:** invented ticket keys in the page's tests; VK-1 done ([5be4c6c](https://github.com/CodeStreamly/Vikha/commit/5be4c6c1c709820165c9abded878f8ffcdd7f005))
* **VK-1:** merge the latest design system check; VK-1 done ([7c27562](https://github.com/CodeStreamly/Vikha/commit/7c2756234ee83ef9363d4386b67fa419c21d7610))
* **VK-1:** the chart no longer freezes: serve the tokens and fonts the design system reads ([9ba7d83](https://github.com/CodeStreamly/Vikha/commit/9ba7d83503cba39a77bca76eac8a9c482d92dd2d))
* **VK-1:** the chart no longer freezes: serve the tokens and fonts the design system reads ([9a8b676](https://github.com/CodeStreamly/Vikha/commit/9a8b676a3a99cfd9936ae96ffe0a1a9601e1ed6e))
* **VK-1:** version.json attests tokens.json and the fonts; the design guard lets it ([e6b4cb6](https://github.com/CodeStreamly/Vikha/commit/e6b4cb630ecdf98a4fc2393c734feb48cf5cb2ce))
* **VK-49:** a copy's secrets are readable only by the containers that read them ([25d6d19](https://github.com/CodeStreamly/Vikha/commit/25d6d191c15e6d8411543cd553bc43e86da15c0b))
* **VK-49:** the page's container sees the shared domain; VK-54 recorded ([f95a2b5](https://github.com/CodeStreamly/Vikha/commit/f95a2b57435144af73a860f25f279f9a46e626c8))
* **VK-51:** the commit gates judge a call in its cd folder; VK-55, VK-56 recorded ([c9c2cc3](https://github.com/CodeStreamly/Vikha/commit/c9c2cc3b886b4136a66db6a5108d1261b02158db))
* **VK-51:** the shell guard closes the security review's findings ([de77e05](https://github.com/CodeStreamly/Vikha/commit/de77e05a8eedd0de3468e5aa06757f86b4f2534e))
* **VK-51:** the shell guard reads quoting, case, globs and deletes as bash does ([7662089](https://github.com/CodeStreamly/Vikha/commit/7662089aef7ef41fc0a1adfda891c11307a8865d))
* **VK-56:** the plugin's settings are a guard file; the question check knows owner-only steps ([45ec36b](https://github.com/CodeStreamly/Vikha/commit/45ec36b738f759b7f7938df432c66efbf0deca24))
* **VK-63:** history guard refuses erasing the git reflog ([68ea54f](https://github.com/CodeStreamly/Vikha/commit/68ea54fec339d5ae3ffd2b019afae5c57f08c807))
* **VK-63:** hook false refusals fixed and the review holes closed fail closed ([d4ae491](https://github.com/CodeStreamly/Vikha/commit/d4ae4914b8f085c7603ec048ff957b0f91439735))
* **VK-63:** merge the guard batch; hook tasks live in agent-kit ([b2b2bec](https://github.com/CodeStreamly/Vikha/commit/b2b2becfb6264b98cb74dbf7efac291f6f491b51))
* **VK-63:** quoted text no longer hides a folder change before a commit ([44fc397](https://github.com/CodeStreamly/Vikha/commit/44fc397ecc15f490f29f6954cfee0c3af4fc67d1))
* **VK-63:** shell guard closes unread-folder and array holes, weakening changes taken back ([d2e7ca1](https://github.com/CodeStreamly/Vikha/commit/d2e7ca158fd06d24703ac2b5b1f655fd8bf453a2))

## [0.2.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.1.0...vikha-v0.2.0) (2026-12-11)


### ⚠ BREAKING CHANGES

* **VK-16:** the server runs on Node, not Python. Rebuild the image and run bash scripts/setup.sh to install the Node dependencies.

### Features

* a new session finds the open items and the owner's last words ([501d96d](https://github.com/CodeStreamly/Vikha/commit/501d96de11e446cfef79369f4aed090773957e5f))
* a question to the owner may not offer him work the agent can do ([c5c7050](https://github.com/CodeStreamly/Vikha/commit/c5c70501af1f67b4093c546ed115db7d02c4dcf8))
* the gate reports by package, says how to rerun a failure and writes report.json ([8c8d387](https://github.com/CodeStreamly/Vikha/commit/8c8d387088d4554745c468b5ec800935f71076b0))
* the gate's report shows each stage's count and a failed stage's errors ([c01c408](https://github.com/CodeStreamly/Vikha/commit/c01c408173914567a769648ca7225fbd311995f6))
* **VK-16:** the server on TypeScript and every hard rule with its own guard ([812762b](https://github.com/CodeStreamly/Vikha/commit/812762b52f7967b40bfa480b1ee01de05be22f26))
* **VK-18:** strict types, no swallowed errors, error reporting port, size limits, guard hooks ([956d456](https://github.com/CodeStreamly/Vikha/commit/956d456205e30e0ba46de173720d691d89281fc8))
* **VK-37:** a hint, never a block, for what an auto memory holds ([d261c92](https://github.com/CodeStreamly/Vikha/commit/d261c927baed309c55b4eb43407c98feceb09f9e))
* **VK-37:** an agent on Stop looks for stale twins after a rule changes ([2e4a30a](https://github.com/CodeStreamly/Vikha/commit/2e4a30aca49ae44e07eb2397ee7584547a6dc048))
* **VK-37:** an answer that changes files keeps the task list in step ([14f0f71](https://github.com/CodeStreamly/Vikha/commit/14f0f71a99f68023aee425552b6576e5a18262d4))
* **VK-37:** no tool call while no session task is in progress ([e496b8e](https://github.com/CodeStreamly/Vikha/commit/e496b8e96c50237785d4f438718bad97052d94c4))
* **VK-37:** open items in the task list keep the agent working ([3f57d23](https://github.com/CodeStreamly/Vikha/commit/3f57d23b853cde8b8c7de546a39faa2310412845))
* **VK-37:** the Claude Code files are written only after their docs page ([11e7ced](https://github.com/CodeStreamly/Vikha/commit/11e7ced0aec3f0d3b51834177da5a0261f4ed89d))
* **VK-38:** each agent works in its own worktree ([a45f88e](https://github.com/CodeStreamly/Vikha/commit/a45f88e6e67bb7976575757afe909cf52a5fee75))
* **VK-39:** dump at every stop, restore in one command, a stage proves the newest dump restores ([e570af8](https://github.com/CodeStreamly/Vikha/commit/e570af8f0adecd38ca613745fed8f29dd4a313cf))
* **VK-40:** develop on an invented seed, run a team's copy from a released image ([b2d605f](https://github.com/CodeStreamly/Vikha/commit/b2d605fb9a302702822a9fe3ed714fd7816a4bf5))
* **VK-43:** a crashed guard never locks the agent out of repairing it ([680b450](https://github.com/CodeStreamly/Vikha/commit/680b45016907ed27c941deb6a10d0d9f812e6c94))
* **VK-44:** a memory hint left unfixed comes back before the stop ([fc1341e](https://github.com/CodeStreamly/Vikha/commit/fc1341eb57f323a32c326269ee929a4a7e05b2d0))
* **VK-45:** a docs read before a compaction no longer counts ([ede932a](https://github.com/CodeStreamly/Vikha/commit/ede932aff950cae0b00a56ecb74ade46d9b25b6d))
* **VK-46:** the item in progress says what the agent does now ([ba3cf3f](https://github.com/CodeStreamly/Vikha/commit/ba3cf3f1cccee9a2e45afb6955c8034818d61bc5))
* **VK-47:** every stage of the gate says what it checked ([069a502](https://github.com/CodeStreamly/Vikha/commit/069a5025e67bf3c87ce3bcbce376d15fa80f309a))
* **VK-48:** the gate's report in color, its last word, and one run per copy ([67b38c0](https://github.com/CodeStreamly/Vikha/commit/67b38c0fbefac2a0d47b54a24d138ab2c1bdeb0d))


### Bug Fixes

* a compaction shows the owner what was saved and put back ([12232bd](https://github.com/CodeStreamly/Vikha/commit/12232bd5b5f8252317b96e5326b567144abf85c1))
* a held item of the session list shows the hold in its subject ([4551a1d](https://github.com/CodeStreamly/Vikha/commit/4551a1db2570bd6fd4ef4aa075675e56630f8739))
* a long paste no longer drops the owner's older words at a compaction ([524cf31](https://github.com/CodeStreamly/Vikha/commit/524cf310d1de1488b84ba3825c0f7d210d9caf3f))
* a path in text the owner pasted is not a file he asked to have read ([d7bb549](https://github.com/CodeStreamly/Vikha/commit/d7bb5498212fa56fd7832f5827599d2342c99b7d))
* a quoted git call counts as one in the guarded repository ([e671d1e](https://github.com/CodeStreamly/Vikha/commit/e671d1ecfbc63f57b6a16b310a999200c0e4e773))
* a request to choose or answer counts as a typed question without "?" ([bc0a498](https://github.com/CodeStreamly/Vikha/commit/bc0a498e6164e19829bd6404a992cdeb4ed997f8))
* agent worktrees are removed once merged; shell guard reads a $'..' group line by line ([bfcd95c](https://github.com/CodeStreamly/Vikha/commit/bfcd95cb643ca45d31d543d32f7029b60ac80e90))
* close three shell guard bypasses; put back only whole owner messages ([6e69f9d](https://github.com/CodeStreamly/Vikha/commit/6e69f9d75b298aee21cd8a246cf18487dfdeee02))
* commit gate counts a call where the command started when its cd may fail ([6035b72](https://github.com/CodeStreamly/Vikha/commit/6035b721274aae94a2ad911c430c87cef9dfc1ba))
* commit gate keeps call order under quotes; the report cannot lose a stage ([89141f9](https://github.com/CodeStreamly/Vikha/commit/89141f93b2a19142c39da9b3699b3997e393d082))
* commit gate reads quoted search text as text; shell guard and keep_going ([07868f2](https://github.com/CodeStreamly/Vikha/commit/07868f24b9cafbf670deb779be018a0b26fbc3c8))
* commit gate sees a quoted git and trusts no quote that holds a separator ([65023ed](https://github.com/CodeStreamly/Vikha/commit/65023ed444fc28930b413adef38367a9bc2554ef))
* shell guard pairs braces as bash does; any variable before git is refused ([d0bbbc4](https://github.com/CodeStreamly/Vikha/commit/d0bbbc40485b518bbe6822a31ad8be9383235cb5))
* shell guard reads a quoted multi-line text as one word and judges what "$(...)" runs ([d2e443c](https://github.com/CodeStreamly/Vikha/commit/d2e443c231a8df7874d7ff5338ea6dc28df2b22c))
* shell guard reads leading words, brace groups and git config as bash does ([04892f5](https://github.com/CodeStreamly/Vikha/commit/04892f5d2d26a4ff5082d8dfeb74fab5ae70f585))
* shell guard reads xargs only as a program; commit gate trusts quotes only when plain ([5e9d870](https://github.com/CodeStreamly/Vikha/commit/5e9d870a6e5c54cdd45b385643271866db624365))
* shell guard refuses a hidden program or git alias next to a protected file ([2105225](https://github.com/CodeStreamly/Vikha/commit/2105225ec96a23230045b97bb0887bc9257fafc8))
* shell guard review round 2; messages between agents carry only hooks and agent rules ([335d2f6](https://github.com/CodeStreamly/Vikha/commit/335d2f60d56125c644b04ab62727c4e613f37578))
* shell guard sees a spreader in any word; every gate stage counts in one form ([5d902ba](https://github.com/CodeStreamly/Vikha/commit/5d902ba92f4d17ce96ec43f29d73621a67334b1e))
* the config guard reads a widened hook matcher as the same hooks ([62f94cd](https://github.com/CodeStreamly/Vikha/commit/62f94cd81a7a29dba60bfb1d4586a7661f9b69f4))
* the hand-off finds the previous session under either account ([78f8ff0](https://github.com/CodeStreamly/Vikha/commit/78f8ff0ed1f45fe47192b6e4f66f35f4249825ba))
* the hand-off leaves this session out by id; tests never see the live list ([517e95e](https://github.com/CodeStreamly/Vikha/commit/517e95e97a9286cfae0e907ed8ad33a10b32e592))
* the shell guard lets only `script [-q] /dev/null cmd` through as a terminal ([2bf170a](https://github.com/CodeStreamly/Vikha/commit/2bf170a92443a770dcfd45535855cba936f18bcf))
* the shell guard no longer takes punctuation or a cd for a protected write ([f62c946](https://github.com/CodeStreamly/Vikha/commit/f62c946209b099bd203da5a1bd9a49ef052f4490))
* the shell guard reads `script -q /dev/null cmd` as the command it runs ([e04ffea](https://github.com/CodeStreamly/Vikha/commit/e04ffea1b7f1c5488089b80ce2beb0afb0376383))
* the shell guard reads a reader that silences its output as a reader ([1c8be2a](https://github.com/CodeStreamly/Vikha/commit/1c8be2a8aa159b7c3d9f2bd637ffd893938c9238))
* the test guard counts a repeated assertion line when a test moves ([bdd14f6](https://github.com/CodeStreamly/Vikha/commit/bdd14f63ae3afcafde4fcde013112f985196d9b0))
* the test guard lets a test move, and matchers stay exact in every version ([84781a4](https://github.com/CodeStreamly/Vikha/commit/84781a4dfa998e67f5e20c58cd25bdb31e87d40b))
* the test guard no longer takes a decoy file as where assertions moved ([76839ab](https://github.com/CodeStreamly/Vikha/commit/76839ab86faf80c72931fa11655c25d719817479))
* **VK-18:** close guard holes: deny always, owner approvals, fail-closed hooks, content stage ([ce73a12](https://github.com/CodeStreamly/Vikha/commit/ce73a1212f51ed59ceada6583324132ef09aa43e))
* **VK-36:** close the guard bypasses and prove the built image runs ([fec6270](https://github.com/CodeStreamly/Vikha/commit/fec6270387fb4ef291d7c0ee67181a64760396b4))
* **VK-37:** a crashed guard blocks the call, and read-only commands pass the shell guard ([99e9332](https://github.com/CodeStreamly/Vikha/commit/99e9332b9f33ed03e128133c0e6f7aa59f88687b))
* **VK-37:** a defect found becomes a session task at once and is never left as acceptable ([af454e2](https://github.com/CodeStreamly/Vikha/commit/af454e2513009f98f0f930cfdab266a16f9dfab9))
* **VK-37:** a deferral is an offer only next to a fix verb ([e2ec7f7](https://github.com/CodeStreamly/Vikha/commit/e2ec7f76d002db3582e1adf9eae110e978551025))
* **VK-37:** a named path with a line number still names the file ([74283e2](https://github.com/CodeStreamly/Vikha/commit/74283e2d71fc941a40bad613e5c0250397fa3dfd))
* **VK-37:** a not-checked section that lists nothing is no loose end ([a4fd50c](https://github.com/CodeStreamly/Vikha/commit/a4fd50c5e425588102a1ae375f68a38b763c7798))
* **VK-37:** a write to a temporary file or to memory is not work ([f0d27ad](https://github.com/CodeStreamly/Vikha/commit/f0d27ad450fc8fdbf26da3a0c69ec190bd8925c5))
* **VK-37:** drop a permission rule Claude Code never matches ([f9b1975](https://github.com/CodeStreamly/Vikha/commit/f9b197584a1335538772ca1a84308526cfe502c6))
* **VK-37:** every shell assignment counts as a write again, but what echo prints ([7fab0c2](https://github.com/CodeStreamly/Vikha/commit/7fab0c2c8aa513372e9b2799e1a7ccd64f52f77f))
* **VK-37:** git itself refuses a commit of a tree the gate did not pass ([fe19ee3](https://github.com/CodeStreamly/Vikha/commit/fe19ee3e78941344f6e906d655b4134250174b63))
* **VK-37:** hooks never lock the agent out, and fewer false alarms ([0c8e2ef](https://github.com/CodeStreamly/Vikha/commit/0c8e2efe2187d9dc71a706865d553708520a4e67))
* **VK-37:** only a plain git add stages an owner's file; fewer false unchecked points ([54853ac](https://github.com/CodeStreamly/Vikha/commit/54853acfdc0997aeb27da396f2c02ae13a608e76))
* **VK-37:** printf -v, read, mapfile and readarray count as assignments in the shell guard ([61537fc](https://github.com/CodeStreamly/Vikha/commit/61537fcd367b39d10c2afa22aee5139c182c7ca3))
* **VK-37:** setter values join the shell guard's other checks, unreadable ones refuse ([c877187](https://github.com/CodeStreamly/Vikha/commit/c877187bf521ef1840822744812b058e2782c196))
* **VK-37:** the agent hook passes the gate ([e70ce1c](https://github.com/CodeStreamly/Vikha/commit/e70ce1c5566c854785e3407dc5668c98b502ecfa))
* **VK-37:** the answer check refuses handing the owner work the agent can do ([675659b](https://github.com/CodeStreamly/Vikha/commit/675659b7c533b2dcb1d42d4e2b76bfbd7e490125))
* **VK-37:** the hooks read Claude Code's files from the account's own config folder ([14d7f85](https://github.com/CodeStreamly/Vikha/commit/14d7f854fcc95a91c97c8c894e70edbeb9128dae))
* **VK-37:** the memory hint about a VK key asks to keep only the decision ([5120e77](https://github.com/CodeStreamly/Vikha/commit/5120e77583fb52fec454fc5c09cfbb594156c318))
* **VK-37:** the shell guard lets git add stage an owner's file ([5f89d48](https://github.com/CodeStreamly/Vikha/commit/5f89d48b8ac5b07553a5c3b00136a01145c168a3))
* **VK-37:** the shell guard reads X+=, A[i]=, for X in and mapfile as writes ([af52382](https://github.com/CodeStreamly/Vikha/commit/af5238298baa048c9419b411127b7cb6cb4a9b73))
* **VK-38:** two worktrees made at once no longer race on git's config ([3dc000c](https://github.com/CodeStreamly/Vikha/commit/3dc000c5eae840e29481c2fe087fec144edd8498))
* **VK-39:** the dump folder is wherever the workspace chooses it ([b2b28d2](https://github.com/CodeStreamly/Vikha/commit/b2b28d22596275368689a511b18225961e55cedd))
* **VK-39:** the restore loads as the app's role without grants; the live check passed ([b99393b](https://github.com/CodeStreamly/Vikha/commit/b99393bd39849e96b14ae87447e83b008232fb31))
* **VK-41:** a git command's paths are read from its -C and --work-tree folder ([1a0e48b](https://github.com/CodeStreamly/Vikha/commit/1a0e48bbb94b700ff2d797af728800ceb33e9c4f))
* **VK-41:** a git path is checked from every folder git may read it from ([51c3275](https://github.com/CodeStreamly/Vikha/commit/51c32759a2b7e0f160557128268950d0e931eed2))
* **VK-41:** the shell guard reads every command that can write a file ([204e647](https://github.com/CodeStreamly/Vikha/commit/204e64706f9cd8594614456a9a9d6bfb04c4e1de))
* **VK-42:** a probe pull request brought the review question; shell guard review findings closed ([3a9ce51](https://github.com/CodeStreamly/Vikha/commit/3a9ce51c4f35a25b5f6c22ba12d582ff0891bb40))

## Changelog

Written by release-please from the commit messages; never edited by hand (`.claude/rules/versioning.md`).
