# Changelog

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
