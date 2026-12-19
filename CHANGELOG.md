# Changelog

## [0.11.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.10.0...vikha-v0.11.0) (2026-12-19)


### Features

* **#11:** members and roles inside a workspace, and the server sends only what a person may see ([bac29c4](https://github.com/CodeStreamly/Vikha/commit/bac29c41a384cbe84fbc1b65ed423955bb9c8191)), closes [#11](https://github.com/CodeStreamly/Vikha/issues/11)
* **#238:** a local copy is entered by name, and one on the internet signs in with google only ([8bb5af5](https://github.com/CodeStreamly/Vikha/commit/8bb5af553918f8db21332d422557512ee03e4dc0)), closes [#263](https://github.com/CodeStreamly/Vikha/issues/263) [#238](https://github.com/CodeStreamly/Vikha/issues/238) [#263](https://github.com/CodeStreamly/Vikha/issues/263)
* **#244:** every row of a workspace's money, settings and AI clients names its workspace ([a12bcdd](https://github.com/CodeStreamly/Vikha/commit/a12bcdd56f9ca90ec9b16136f09cbaebf0f3096f)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#244:** every store reads and writes only inside its workspace ([94c666a](https://github.com/CodeStreamly/Vikha/commit/94c666a8922dda1bb4898742c186fdad9ee7663e)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#247:** the workspace settings window opens on the page with the copy's real values ([e765a2f](https://github.com/CodeStreamly/Vikha/commit/e765a2f5f08c308ca5e3c741309cd336f27da5e2)), closes [#247](https://github.com/CodeStreamly/Vikha/issues/247)
* **#248:** an agent undoes a migration it is still writing in the development database ([d37bd5f](https://github.com/CodeStreamly/Vikha/commit/d37bd5f4af32535e20134a81a3548e6d53587365)), closes [#248](https://github.com/CodeStreamly/Vikha/issues/248)
* **#250:** the demo workspace is an invented studio put in through the use cases ([67f83e9](https://github.com/CodeStreamly/Vikha/commit/67f83e9f2e48f9fc0695470d91bec8ac6a31691f)), closes [#250](https://github.com/CodeStreamly/Vikha/issues/250)
* **#252:** an agent asks a person before an update, and deletes a workspace only on vikha's page ([5e277ee](https://github.com/CodeStreamly/Vikha/commit/5e277ee55734dbf2ad10e9e4ab67266eb18cf886)), closes [#252](https://github.com/CodeStreamly/Vikha/issues/252)
* **#257:** the demo studio lives from 1 jan 2026 and catches up each day it is read ([f96c09b](https://github.com/CodeStreamly/Vikha/commit/f96c09bfa92b3063559133172247cda6d43f1770)), closes [#257](https://github.com/CodeStreamly/Vikha/issues/257)
* **#273:** vikha has its icon, favicon, install manifest and link previews ([db206f6](https://github.com/CodeStreamly/Vikha/commit/db206f6b997308fdfda4cc2d55cc32bca3950c30)), closes [#273](https://github.com/CodeStreamly/Vikha/issues/273)
* **#274:** the person who entered says which of the tracker's people they are ([1a484f8](https://github.com/CodeStreamly/Vikha/commit/1a484f82c8d2d91a78b7245a79f88d77fc94ba73)), closes [#274](https://github.com/CodeStreamly/Vikha/issues/274)
* **#275:** an agent is told what changed in the plan, over mcp events ([fe962ab](https://github.com/CodeStreamly/Vikha/commit/fe962ab36ffeabca43291998d7621db895e4e928)), closes [#275](https://github.com/CodeStreamly/Vikha/issues/275)
* **#294:** the settings window saves everything it shows, with who changed it and why ([4943ca9](https://github.com/CodeStreamly/Vikha/commit/4943ca93552d23117cc4638d8e09844499950188)), closes [#301](https://github.com/CodeStreamly/Vikha/issues/301) [#294](https://github.com/CodeStreamly/Vikha/issues/294)
* **#296:** an ai client's grant carries the person who allowed it, and its agent sees what they may ([8937069](https://github.com/CodeStreamly/Vikha/commit/893706954d2a624c67d67579a559264687cb1d27)), closes [#296](https://github.com/CodeStreamly/Vikha/issues/296)
* **#297:** a person's load and a payment's expected due day are computed once, in the shared domain ([c16d913](https://github.com/CodeStreamly/Vikha/commit/c16d91313ccc13f0b7da546bc1d063d40edb7d24)), closes [#297](https://github.com/CodeStreamly/Vikha/issues/297)
* **#303:** a defect is filed at once, a security hole privately, after a search for what is near it ([f9b1f98](https://github.com/CodeStreamly/Vikha/commit/f9b1f98f92b1e6db5fe4adf2d0731217595164d3)), closes [#303](https://github.com/CodeStreamly/Vikha/issues/303)
* **#303:** a security hole is told only in a private advisory until its fix is released ([8866efb](https://github.com/CodeStreamly/Vikha/commit/8866efbed69b2320e7f06c0d648c38d7c7d1889c)), closes [#303](https://github.com/CodeStreamly/Vikha/issues/303)
* **#303:** the gate refuses a known-issue mark without its open issue, and every security mark ([dd4d588](https://github.com/CodeStreamly/Vikha/commit/dd4d588aa64f5faab4ed547f80f33fc6d85dc7f2)), closes [#303](https://github.com/CodeStreamly/Vikha/issues/303)


### Bug Fixes

* **#247:** the settings window sends the team only to one who may see the people ([b51993f](https://github.com/CodeStreamly/Vikha/commit/b51993f3fbabd414bb406bdb7717be779a4f1a66)), closes [#247](https://github.com/CodeStreamly/Vikha/issues/247)
* **#248:** the rollback reaches psql only as sql, and its imported check asks before an edit ([970adb0](https://github.com/CodeStreamly/Vikha/commit/970adb0921f8458dc2242bf34e5afa05bd38a9cd)), closes [#248](https://github.com/CodeStreamly/Vikha/issues/248)
* **#274:** the tracker match is read only by the copy's owner, and by an agent only with the chart ([aab9d9f](https://github.com/CodeStreamly/Vikha/commit/aab9d9ff33282f7529d4db0bebd79853e907db62)), closes [#274](https://github.com/CodeStreamly/Vikha/issues/274)
* **#299:** a fee names only the client payments its person may see ([c770917](https://github.com/CodeStreamly/Vikha/commit/c77091791f33bdc1a527788e9451b7dd1ea2a3ac)), closes [#299](https://github.com/CodeStreamly/Vikha/issues/299)
* **#299:** a procurement is recorded only in a project its person may see ([d190c78](https://github.com/CodeStreamly/Vikha/commit/d190c78c8a4963a13a28c3fca060d0d5b0190455)), closes [#299](https://github.com/CodeStreamly/Vikha/issues/299)
* **#316:** only the owner moves time off's calendar; the tracker is called only on public https ([0ff835d](https://github.com/CodeStreamly/Vikha/commit/0ff835d58600944ff3b37a351ffc6e9970488b2b)), closes [#318](https://github.com/CodeStreamly/Vikha/issues/318) [#316](https://github.com/CodeStreamly/Vikha/issues/316) [#317](https://github.com/CodeStreamly/Vikha/issues/317)
* **#319:** the tracker's address check calls ipv6 only in global unicast, outside its special blocks ([b1b3ef9](https://github.com/CodeStreamly/Vikha/commit/b1b3ef997834f9d67b094ff41307d326fcc5485a)), closes [#319](https://github.com/CodeStreamly/Vikha/issues/319)
* **#320:** a change is recorded by the person the server knows the caller as ([d1c56c3](https://github.com/CodeStreamly/Vikha/commit/d1c56c3c85abbe5e29924420d585f217061cbd12)), closes [#320](https://github.com/CodeStreamly/Vikha/issues/320)
* **#321:** the tracker is connected to only at the public addresses its own lookup checked ([739bc08](https://github.com/CodeStreamly/Vikha/commit/739bc083595eab0dad4098ea4908fe6893ff0c3e)), closes [#321](https://github.com/CodeStreamly/Vikha/issues/321)
* **#325:** the development server names the rebuild when its image lacks a package the code imports ([be5c413](https://github.com/CodeStreamly/Vikha/commit/be5c4139e3dc4b582e2b26faed74a438db2a9baa)), closes [#325](https://github.com/CodeStreamly/Vikha/issues/325)
* **#326:** on a copy with sign-in, a client grant that names nobody is refused until allowed again ([74818ef](https://github.com/CodeStreamly/Vikha/commit/74818ef0fce707a2a82ea9bd12610af8a88f18e4)), closes [#326](https://github.com/CodeStreamly/Vikha/issues/326)
* **#328:** earned value counts every hour logged, however long ago ([9913063](https://github.com/CodeStreamly/Vikha/commit/99130632c7f744c633b23ad070eb23d5b14739a9)), closes [#328](https://github.com/CodeStreamly/Vikha/issues/328)
* **#331:** the gate counts every pytest run of a stage ([49e757e](https://github.com/CodeStreamly/Vikha/commit/49e757e8fd434070cebb081687ca86b42d369f88)), closes [#331](https://github.com/CodeStreamly/Vikha/issues/331)
* **#333:** the mutation stages copy no coverage folder a test stage beside them rewrites ([c8c067a](https://github.com/CodeStreamly/Vikha/commit/c8c067a7ef7d9f2325c73c12c8e3b9759223e6ca)), closes [#333](https://github.com/CodeStreamly/Vikha/issues/333)

## [0.10.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.9.0...vikha-v0.10.0) (2026-12-18)


### Features

* **#212:** a deleted receipt or procurement comes back with undo ([0a79688](https://github.com/CodeStreamly/Vikha/commit/0a79688d576e3d2b707552b685abf2cac54683c0)), closes [#212](https://github.com/CodeStreamly/Vikha/issues/212)
* **#216:** the server says when a night update did not run ([7c13dc4](https://github.com/CodeStreamly/Vikha/commit/7c13dc4e5a8f3c964117da3674dc248bf5bc5a97)), closes [#216](https://github.com/CodeStreamly/Vikha/issues/216)
* **#217:** every breaking release says what a copy must do, in a file an agent reads ([9dfd93c](https://github.com/CodeStreamly/Vikha/commit/9dfd93c63306df34b3d240afd9982721492ca8a1)), closes [#217](https://github.com/CodeStreamly/Vikha/issues/217)
* **#220:** ai clients connect from settings in one step, through the copy's consent window ([0dbd098](https://github.com/CodeStreamly/Vikha/commit/0dbd0982896213b07aca39ef01c54de115b9a1c6)), closes [#220](https://github.com/CodeStreamly/Vikha/issues/220)
* **#221:** an mcp client signs in with oauth instead of the copy's key ([c814fc1](https://github.com/CodeStreamly/Vikha/commit/c814fc15121b5ae679f3df10cd700716f2b50a9f)), closes [#221](https://github.com/CodeStreamly/Vikha/issues/221)
* **#222:** mcp clients work with their own rights, and the copy lists, changes and disconnects them ([7cc06e4](https://github.com/CodeStreamly/Vikha/commit/7cc06e4cd8ace3539dd55c1285097d7edc490858)), closes [#222](https://github.com/CodeStreamly/Vikha/issues/222)
* **#227:** a migration or rollback is written only after context7 was asked ([71f576b](https://github.com/CodeStreamly/Vikha/commit/71f576b465afc000f40af1aeee921bbd770dad9f)), closes [#227](https://github.com/CodeStreamly/Vikha/issues/227)
* **#230:** «check for updates» asks the releases now and offers a newer one ([2a37769](https://github.com/CodeStreamly/Vikha/commit/2a37769705c069168d1d7ea431d8d642b54532f2)), closes [#230](https://github.com/CodeStreamly/Vikha/issues/230)
* **#232:** about vikha shows where to support the author, copied with one press ([4cda3f6](https://github.com/CodeStreamly/Vikha/commit/4cda3f6d264197ccd69e13946d3866cdad57b364)), closes [#232](https://github.com/CodeStreamly/Vikha/issues/232)
* **#236:** sign in with google, only the team gets in, the page opens once signed in ([bcf7e31](https://github.com/CodeStreamly/Vikha/commit/bcf7e3129298bde7475fc21ccc5d8b551c2679c7)), closes [#236](https://github.com/CodeStreamly/Vikha/issues/236)
* **#54:** a new copy opens on a demo for its first person, and its owner can delete the workspace ([dc95f2d](https://github.com/CodeStreamly/Vikha/commit/dc95f2dedc3eace973df3b8b380c7e5511353e07)), closes [#54](https://github.com/CodeStreamly/Vikha/issues/54)
* **#5:** a workspace's settings, tracker shape and team live in the database, tokens sealed ([08cda52](https://github.com/CodeStreamly/Vikha/commit/08cda52f5496282053553f81865ed2aa192f6b37)), closes [#5](https://github.com/CodeStreamly/Vikha/issues/5)
* **#64:** a fresh install pulls its tasks as it starts ([f334774](https://github.com/CodeStreamly/Vikha/commit/f33477402b6184b958e243be1cf514089873f883)), closes [#64](https://github.com/CodeStreamly/Vikha/issues/64)


### Bug Fixes

* **#215:** an upgrade brings the release's bundle and the updater along, not the app alone ([70cf84c](https://github.com/CodeStreamly/Vikha/commit/70cf84ca23fc2c2339a6209702ed72254180935f)), closes [#215](https://github.com/CodeStreamly/Vikha/issues/215)
* **#218:** about vikha names the page's own build, and the page's files are pinned uncached ([c189f61](https://github.com/CodeStreamly/Vikha/commit/c189f61fe20c060a1c3d257b501204b083684036)), closes [#218](https://github.com/CodeStreamly/Vikha/issues/218)
* **#224:** the dev page builder sees a changed build script ([913aa22](https://github.com/CodeStreamly/Vikha/commit/913aa2283d48c22b2e210966bef43fee1f166a1e)), closes [#224](https://github.com/CodeStreamly/Vikha/issues/224)
* **#225:** every table in public has row level security on, and anon and authenticated hold no grant ([c781045](https://github.com/CodeStreamly/Vikha/commit/c7810456347eb8c62e83f44bdc896bac8a1d4eb7)), closes [#225](https://github.com/CodeStreamly/Vikha/issues/225)
* **#225:** no function or sequence in public is open to every role, anon or authenticated ([af2fecc](https://github.com/CodeStreamly/Vikha/commit/af2feccccc11d827a43c778d9d76d3315e3fde4f)), closes [#225](https://github.com/CodeStreamly/Vikha/issues/225)
* **#226:** start stops on a migration in the history that has no file ([9f54cb4](https://github.com/CodeStreamly/Vikha/commit/9f54cb40a9518d7306fc18a23681d3ffaad1bb4d)), closes [#226](https://github.com/CodeStreamly/Vikha/issues/226)
* **#228:** every migration has a rollback, tested down and up again on a throwaway database ([05a5f9a](https://github.com/CodeStreamly/Vikha/commit/05a5f9ac6d5e8a64c4c89733f36f25345fe02e9e)), closes [#228](https://github.com/CodeStreamly/Vikha/issues/228)
* **#229:** an agent's worktree is removed once the commit that brought its work is pushed ([39a1a17](https://github.com/CodeStreamly/Vikha/commit/39a1a17a9608f6113cd5261ffd6a2076ee0855e9)), closes [#229](https://github.com/CodeStreamly/Vikha/issues/229)
* **#229:** only commits made after the worktree vouch for its work, and several may be named ([2eb823c](https://github.com/CodeStreamly/Vikha/commit/2eb823c8cc68aa6676f0516fa30c0cf469569be8)), closes [#229](https://github.com/CodeStreamly/Vikha/issues/229)
* **#236:** closed routes are matched as the router sees them, and only an offered way signs in ([1f40452](https://github.com/CodeStreamly/Vikha/commit/1f40452cc7940b882a3c7a2dd5c2c5d40180540b)), closes [#236](https://github.com/CodeStreamly/Vikha/issues/236)
* **#243:** a workspace with no tracker opens its plan without the refresh-failed strip ([e6954c9](https://github.com/CodeStreamly/Vikha/commit/e6954c9f0824d44117e24723e572eba55b588f72)), closes [#243](https://github.com/CodeStreamly/Vikha/issues/243)
* **#54:** a workspace's owner is kept only where it has none, so two first sign-ins make one owner ([4b65d7e](https://github.com/CodeStreamly/Vikha/commit/4b65d7e587133dae2de03daa88592cd113bdfb5c)), closes [#54](https://github.com/CodeStreamly/Vikha/issues/54)
* **#5:** the team file is the team while it is there; the page asks nothing through browser dialogs ([fa4cc43](https://github.com/CodeStreamly/Vikha/commit/fa4cc43c7892f7aad0b7a5a02d072e8b0d704eab)), closes [#5](https://github.com/CodeStreamly/Vikha/issues/5)

## [0.9.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.8.0...vikha-v0.9.0) (2026-12-17)


### ⚠ BREAKING CHANGES

* **#197:** a copy installed before this version recorded its migrations under the old names; rename them in schema_migrations (0001_settings -> 20261208143533_settings ... 0008_agent_key -> 20261217101344_agent_key) before upgrading, or start from a fresh database.

### Features

* **#144:** edits to the same record never overwrite each other ([2063154](https://github.com/CodeStreamly/Vikha/commit/20631548ff4dbca443590206a57da3a4f801328a)), closes [#144](https://github.com/CodeStreamly/Vikha/issues/144)
* **#145:** background work runs as jobs in a queue ([d911379](https://github.com/CodeStreamly/Vikha/commit/d9113790e040510f5f36ea90a07dbb0cebbbf021)), closes [#145](https://github.com/CodeStreamly/Vikha/issues/145)
* **#154:** todo holds only what can be taken now; blocked follows the links, paused needs a reason ([26d961c](https://github.com/CodeStreamly/Vikha/commit/26d961c41d0017606d4a37334c61a210e50f14b3)), closes [#154](https://github.com/CodeStreamly/Vikha/issues/154)
* **#156:** a pull settles closed cards: done, released with its version, or cancelled ([7bf4d73](https://github.com/CodeStreamly/Vikha/commit/7bf4d73486f31ec421f511b87eecb872e943ee5d)), closes [#156](https://github.com/CodeStreamly/Vikha/issues/156)
* **#157:** test data comes from factories, each pinned by a smoke test ([3de6382](https://github.com/CodeStreamly/Vikha/commit/3de638204f5accc44ab9b18296e5d1fe3ba8be6b)), closes [#157](https://github.com/CodeStreamly/Vikha/issues/157)
* **#158:** a test that cannot fail is refused by the linter ([a27c584](https://github.com/CodeStreamly/Vikha/commit/a27c584a0a5b34d31518a7b943ff5d877dee0919)), closes [#158](https://github.com/CodeStreamly/Vikha/issues/158)
* **#160:** dependency-cruiser runs its strict preset and finds dead layers ([5af4da5](https://github.com/CodeStreamly/Vikha/commit/5af4da5f05d1a5d32479d88b1fb9784b80fc348e)), closes [#160](https://github.com/CodeStreamly/Vikha/issues/160)
* **#161:** coverage holds per file and a change's own lines are mutated ([8f98af6](https://github.com/CodeStreamly/Vikha/commit/8f98af69e81aa731ce163b9ee00a1b72566e901c)), closes [#161](https://github.com/CodeStreamly/Vikha/issues/161)
* **#184:** an agent works in the copy through mcp with the copy's key ([0d180de](https://github.com/CodeStreamly/Vikha/commit/0d180deeedd33b316013ff2bb1c066237718c0d2)), closes [#184](https://github.com/CodeStreamly/Vikha/issues/184)
* **#198:** a settings conflict shows in the design system's notice, a theme change asks nothing ([cf1c451](https://github.com/CodeStreamly/Vikha/commit/cf1c45160efd8219bbe632d526072665f6f399d9)), closes [#198](https://github.com/CodeStreamly/Vikha/issues/198)


### Bug Fixes

* **#124:** the dev tools take the fixed minimatch and qs ([3e53495](https://github.com/CodeStreamly/Vikha/commit/3e534957a9ca2cf1e77e01574c0462a9a4d7abc9)), closes [#124](https://github.com/CodeStreamly/Vikha/issues/124)
* **#125:** tasks start puts an issue with no card on the board, then moves it ([9d40841](https://github.com/CodeStreamly/Vikha/commit/9d408413bc34df5b768fa65ef96640caec43d119)), closes [#125](https://github.com/CodeStreamly/Vikha/issues/125) [#150](https://github.com/CodeStreamly/Vikha/issues/150)
* **#141:** a copy's google files reach the app on linux too ([d96083a](https://github.com/CodeStreamly/Vikha/commit/d96083a231a55271cb7f649a8d7d727793fca83d)), closes [#141](https://github.com/CodeStreamly/Vikha/issues/141)
* **#156:** an issue closed by hand is released by the first release made after its close ([6a841ad](https://github.com/CodeStreamly/Vikha/commit/6a841adfb7614796115ffd72c863a60749fa0229)), closes [#156](https://github.com/CodeStreamly/Vikha/issues/156)
* **#197:** the database guard lets a wipe through only as a line's first command ([ad0f2b2](https://github.com/CodeStreamly/Vikha/commit/ad0f2b29b62b7daaa2d27b09f536d62f467febb7)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard names no stack on a line with a parenthesis or another docker ([df01d61](https://github.com/CodeStreamly/Vikha/commit/df01d612ef15396768fda8e59e55bf92931eef88)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard names the local stack before it lets a wipe through ([d1956e1](https://github.com/CodeStreamly/Vikha/commit/d1956e1ec67a3f95ca1301f863f6682fd9cbae8e)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard reads a supabase or postgres command the way the tool does ([33cf68d](https://github.com/CodeStreamly/Vikha/commit/33cf68d4caa51135c52f10af6b6c09a8f8ab3e12)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard reads the stack's config the way the cli does ([863c6fd](https://github.com/CodeStreamly/Vikha/commit/863c6fda31688819c57fc7002f58950571d38673)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard refuses a stack whose env files could move the cli ([231efa5](https://github.com/CodeStreamly/Vikha/commit/231efa53c25c5b144878cc8ff8e473e2470b0cea)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard takes a folder as the system finds it ([4fd7a88](https://github.com/CodeStreamly/Vikha/commit/4fd7a88a7bb0b8a8bd4eff6596a930906ffd41ba)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)
* **#197:** the database guard trusts no folder a substitution or a link could change ([30f10c9](https://github.com/CodeStreamly/Vikha/commit/30f10c9bb77bd315947b3001dd1e15aaa8c60d80)), closes [#197](https://github.com/CodeStreamly/Vikha/issues/197)


### Code Refactoring

* **#197:** migrations are made and named by the supabase cli ([85a7993](https://github.com/CodeStreamly/Vikha/commit/85a799378ff54b76497f98a0f94a811d70dd57b4))

## [0.8.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.7.0...vikha-v0.8.0) (2026-12-16)


### Features

* **#143:** settings shows the night updates, a release that needs a person, the last night update ([0f22b28](https://github.com/CodeStreamly/Vikha/commit/0f22b285c1745a91b2ad82ae55cfee4696a14a86)), closes [#143](https://github.com/CodeStreamly/Vikha/issues/143)


### Bug Fixes

* **#149:** a release closes no issue its commits only refer to ([7adfb0d](https://github.com/CodeStreamly/Vikha/commit/7adfb0dbc45d73325c994870279fb3b953c70b50)), closes [#149](https://github.com/CodeStreamly/Vikha/issues/149)

## [0.7.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.6.0...vikha-v0.7.0) (2026-12-16)


### Features

* **#142:** a copy updates itself at night, never past a breaking release ([6d2c967](https://github.com/CodeStreamly/Vikha/commit/6d2c96739a34c8c33d6f5e46e5749b2fd97a0def)), closes [#51](https://github.com/CodeStreamly/Vikha/issues/51) [#142](https://github.com/CodeStreamly/Vikha/issues/142)


### Bug Fixes

* **#142:** a copy installs at night only a release marked for it, so a failed marking fails closed ([731300d](https://github.com/CodeStreamly/Vikha/commit/731300dcbea1ff9381043209fc7390efaf1da149)), closes [#142](https://github.com/CodeStreamly/Vikha/issues/142)

## [0.6.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.5.0...vikha-v0.6.0) (2026-12-16)


### Features

* **#138:** install.sh gives a hand-set copy the update button, and the domain reaches the app ([604d099](https://github.com/CodeStreamly/Vikha/commit/604d0997ca20ada7b94d461a6c1c32603b00b902)), closes [#138](https://github.com/CodeStreamly/Vikha/issues/138)


### Bug Fixes

* **#140:** a copy's secrets reach its containers on macOS and linux with no root ([cf9f910](https://github.com/CodeStreamly/Vikha/commit/cf9f910bf737ad907d5a4e047226882571a9d6cd)), closes [#140](https://github.com/CodeStreamly/Vikha/issues/140)

## [0.5.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.4.2...vikha-v0.5.0) (2026-12-16)


### Features

* **#105:** the core names no outside service; jira, the nbu and the rest stay in their adapters ([93adf41](https://github.com/CodeStreamly/Vikha/commit/93adf416d87ffab84e4ee9882e566f56c80ded90)), closes [#105](https://github.com/CodeStreamly/Vikha/issues/105)
* **#113:** the documentation site renders the repository's own docs ([16b7986](https://github.com/CodeStreamly/Vikha/commit/16b7986a74b0a1faacad761baa3a7e12a99b8768)), closes [#113](https://github.com/CodeStreamly/Vikha/issues/113)
* **#115:** every source file names its licence in spdx lines ([1591820](https://github.com/CodeStreamly/Vikha/commit/1591820129d5abc95685f136f55f5b151c750592)), closes [#115](https://github.com/CodeStreamly/Vikha/issues/115)
* **#120:** the stage open-core proves no AGPL file depends on ee/ ([6fc4e36](https://github.com/CodeStreamly/Vikha/commit/6fc4e36c36c46231ab427f9f036cad725d45d269)), closes [#120](https://github.com/CodeStreamly/Vikha/issues/120)
* **#63:** the development backup survives supabase restarts and a stale dump is reported ([c8ca456](https://github.com/CodeStreamly/Vikha/commit/c8ca45651116336cca64cc1a409bbfa60c7f1ddc)), closes [#63](https://github.com/CodeStreamly/Vikha/issues/63)
* **#86:** design system 1797443269-863a, and the agent brings the designer's clone up to date ([7079af6](https://github.com/CodeStreamly/Vikha/commit/7079af6da991f9fdb323af5c1bccade4511dd42c)), closes [#86](https://github.com/CodeStreamly/Vikha/issues/86)


### Bug Fixes

* **#113:** readme, contributing and self-hosting reach the docs site through symlinks ([c8e84d6](https://github.com/CodeStreamly/Vikha/commit/c8e84d6723e6592ec14189f94ea447f9fe7dff1f)), closes [#113](https://github.com/CodeStreamly/Vikha/issues/113)
* **#113:** the docs pages carry no HTML comments, which MDX cannot parse ([8f88d42](https://github.com/CodeStreamly/Vikha/commit/8f88d42cbb0e1b694d2b3d7ed9a7995a3591c19a)), closes [#113](https://github.com/CodeStreamly/Vikha/issues/113)
* **#113:** the docs site shows readme, contributing and self-hosting; the gate checks it builds ([bd5d092](https://github.com/CodeStreamly/Vikha/commit/bd5d0928d6faced5efdd7c5b7738bdfe824954ad)), closes [#113](https://github.com/CodeStreamly/Vikha/issues/113)
* **#113:** the docs site's home links to the readme, self-hosting and contributing on GitHub ([fa5c8b3](https://github.com/CodeStreamly/Vikha/commit/fa5c8b3c87c9f39571c51aa74a79a33d57b0402e)), closes [#113](https://github.com/CodeStreamly/Vikha/issues/113)
* **#121:** code scanning runs on every push, and its first alert is fixed ([c965fc7](https://github.com/CodeStreamly/Vikha/commit/c965fc74a464b5acb607eb060524c339814b875f)), closes [#121](https://github.com/CodeStreamly/Vikha/issues/121)
* **#19:** an open page offers the reload when the server is upgraded under it ([d67c795](https://github.com/CodeStreamly/Vikha/commit/d67c795ca0738e27d6be1a80bad1784fcbbec024)), closes [#19](https://github.com/CodeStreamly/Vikha/issues/19)

## [0.4.2](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.4.1...vikha-v0.4.2) (2026-12-16)


### Bug Fixes

* **#122:** the released image runs natively on Apple-silicon Macs ([792b2e4](https://github.com/CodeStreamly/Vikha/commit/792b2e417a722c38b832fbf3a80f7cd03fc51951)), closes [#122](https://github.com/CodeStreamly/Vikha/issues/122)

## [0.4.1](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.4.0...vikha-v0.4.1) (2026-12-16)


### Miscellaneous Chores

* first commit ([a74966c](https://github.com/CodeStreamly/Vikha/commit/a74966c82c707bb4640a573e57d7658467f96553))

## Changelog
