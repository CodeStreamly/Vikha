# Changelog

## [0.28.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.27.0...vikha-v0.28.0) (2027-01-02)


### ⚠ BREAKING CHANGES

* **VH-930:** a copy of your own whose `compose.override.yaml` names `calendar-auth` takes that part out before the update, or the new version does not start and the update goes back. `TIME_OFF_CALENDAR_ID`, `TIME_OFF_ICS_URL` and the calendar's two files in `secrets/` may be taken out: nothing reads them (`deploy/upgrades/0.28.0.json`).

### Features

* **VH-924:** an AI agent saves a copy of the data to a file itself, with no browser ([4a8d409](https://github.com/CodeStreamly/Vikha/commit/4a8d409721f2836fa1fb76003659bf455c78692b))
* **VH-930:** time off is kept in Vikha alone, and no calendar is read or written ([15867d1](https://github.com/CodeStreamly/Vikha/commit/15867d1b95a0d6eee28c00f452dced7a742495dc))


### Bug Fixes

* **VH-953:** an open page offers to load another build of the version it runs ([ec62a90](https://github.com/CodeStreamly/Vikha/commit/ec62a90ecfbe6840db6b597058db1aa8d5e9a65b))

## [0.27.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.26.0...vikha-v0.27.0) (2027-01-02)


### Features

* **VH-834:** tasks are linked, and each link says what it is for ([8d18264](https://github.com/CodeStreamly/Vikha/commit/8d1826458a9b0b8f90c9d5835d9503d581e2e75c))
* **VH-919:** an agent gets a short answer about a task, and finds the tasks it needs by words ([f6c93a2](https://github.com/CodeStreamly/Vikha/commit/f6c93a276bffac5f17cf6e95152e3c294ab96eb8))


### Bug Fixes

* **VH-844:** nothing waits for the database without end, and no request reads what nobody asked for ([93e2d81](https://github.com/CodeStreamly/Vikha/commit/93e2d81ff9cca1fc7eb99766008dd69aa0b44020))
* **VH-918:** every change and every answer goes by the rights a person has at that very moment ([dfce0be](https://github.com/CodeStreamly/Vikha/commit/dfce0bee95c4878fa220574ca6f638ac05c5baee))
* **VH-947:** the stream of changes ends at its time also for a page that stopped reading it ([657242b](https://github.com/CodeStreamly/Vikha/commit/657242b2c1a126aaf7203517dbd5153aae8b7679))
* **VH-952:** a start that cannot change the database names the migration that did not run ([af4c81b](https://github.com/CodeStreamly/Vikha/commit/af4c81bf7d0c3fd24a6cbf8be4869d98727840ae))

## [0.26.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.25.1...vikha-v0.26.0) (2027-01-01)


### Features

* **VH-37:** a company keeps its own priorities, and removing one never loses a task's place ([1dbff57](https://github.com/CodeStreamly/Vikha/commit/1dbff574b709117db0f941f4f867efa26421fbd1))

## [0.25.1](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.25.0...vikha-v0.25.1) (2027-01-01)


### Bug Fixes

* **VH-839:** a refresh reads the team's calendar in a workspace that reads no tracker ([65a60e0](https://github.com/CodeStreamly/Vikha/commit/65a60e00a245fb6f2979c4116acf526b41387798))
* **VH-840:** every server of a workspace draws the projects in the order its page ranks them ([b59eb1e](https://github.com/CodeStreamly/Vikha/commit/b59eb1e83dd9ecf8956249a8bc03076bef044ea8))
* **VH-841:** a save beside a delete of the workspace or of its example is kept, not failed ([c4315e0](https://github.com/CodeStreamly/Vikha/commit/c4315e0002b03f5a10f6c4e399dd010a441360a1))
* **VH-902:** a save and an answer go by the rights asked again after a wait ([1a42b19](https://github.com/CodeStreamly/Vikha/commit/1a42b1982f69dd89fe255cb1fc850025e3f925db))

## [0.25.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.24.1...vikha-v0.25.0) (2026-12-31)


### Features

* **#235:** the tasks pulled from a tracker are kept in the database and outlive the server's disk ([b52cd7b](https://github.com/CodeStreamly/Vikha/commit/b52cd7bab1e5b86c72cd6bc732ef7d9f3a185a4f)), closes [#235](https://github.com/CodeStreamly/Vikha/issues/235)
* **#24:** the company's other costs are kept by category and shared out in the profit and loss ([b191716](https://github.com/CodeStreamly/Vikha/commit/b19171634cf7c5f67b95fc9b2008a0f5c1b98abd)), closes [#24](https://github.com/CodeStreamly/Vikha/issues/24)
* **#564:** a payment is added on the page, kept while its amount is open, and taken out ([f990d4f](https://github.com/CodeStreamly/Vikha/commit/f990d4fe0e63266e72c2a4a86d494c2d9a216c48)), closes [#564](https://github.com/CodeStreamly/Vikha/issues/564)
* **#791:** a payment may be in any currency the bank has a rate for ([66a290c](https://github.com/CodeStreamly/Vikha/commit/66a290c24a5906487b93f7e58cb09766978f4f7f)), closes [#791](https://github.com/CodeStreamly/Vikha/issues/791)


### Bug Fixes

* a change reads from the database only the records that changed ([8e96ebd](https://github.com/CodeStreamly/Vikha/commit/8e96ebddc38496073fceac4befae2a9f81c64024))
* a person invited where no tracker is connected is on the team from their first visit ([57f1960](https://github.com/CodeStreamly/Vikha/commit/57f1960c63b3e1e2341a1dc5e787123e3f405aa2))
* a server that starts waits for a database with no connection to spare ([0842b47](https://github.com/CodeStreamly/Vikha/commit/0842b471aa8f80d28bbeda7b1c844a1b2bb04183))
* an agent's refresh with no tracker connected answers with the plan as it is kept ([4bd11aa](https://github.com/CodeStreamly/Vikha/commit/4bd11aa879c848c4234324647e5aa7033507705c))
* an error a library tells in an object is logged by its words ([cc9a117](https://github.com/CodeStreamly/Vikha/commit/cc9a1173948ba0f087bd4fa49ab9e4e2df9f32c8))
* an older reading of the team's calendar never takes the place of a newer one ([27f6d4f](https://github.com/CodeStreamly/Vikha/commit/27f6d4faa23b98e3017b29118aab4b6fe215b4b8))
* what one server of a copy keeps is seen at once on every other ([dc3594a](https://github.com/CodeStreamly/Vikha/commit/dc3594a8aaec5335455b71010f72c8db89a55463))

## [0.24.1](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.24.0...vikha-v0.24.1) (2026-12-30)


### Bug Fixes

* **#853:** the browser keeps the page's files and is sent again only those that changed ([e459eba](https://github.com/CodeStreamly/Vikha/commit/e459ebaa13038d7f405892b46b46c36b38fd4e88)), closes [#853](https://github.com/CodeStreamly/Vikha/issues/853)
* **#854:** an agent's request and the deletion of a workspace stand in the window's middle ([bc4c16c](https://github.com/CodeStreamly/Vikha/commit/bc4c16cfa2da11571c918d77259645142e72286b)), closes [#854](https://github.com/CodeStreamly/Vikha/issues/854)

## [0.24.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.23.0...vikha-v0.24.0) (2026-12-30)


### Features

* **#235:** the login before a copy is asked once for all of its addresses ([0cfa59e](https://github.com/CodeStreamly/Vikha/commit/0cfa59e96628350ef88823c48202e7c74fec114e)), closes [#235](https://github.com/CodeStreamly/Vikha/issues/235)


### Bug Fixes

* **#235:** a browser asks for the copy's login once when a page is opened ([67c8b28](https://github.com/CodeStreamly/Vikha/commit/67c8b28c16187356b4ea84f08374b7cad028cf58)), closes [#235](https://github.com/CodeStreamly/Vikha/issues/235)

## [0.23.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.22.0...vikha-v0.23.0) (2026-12-30)


### Features

* **#235:** a copy can ask for one login and password before it shows anything ([9c5c541](https://github.com/CodeStreamly/Vikha/commit/9c5c541b8d34faa05a710632570f9566788b8050)), closes [#235](https://github.com/CodeStreamly/Vikha/issues/235)
* **#235:** a copy with no disk of its own takes its key from the environment ([43c5014](https://github.com/CodeStreamly/Vikha/commit/43c50141f2bc2992a0ca19a939ab7513a3a64bdb)), closes [#235](https://github.com/CodeStreamly/Vikha/issues/235)
* **#260:** the owner of a copy saves all of its data to a file they choose ([0072ec0](https://github.com/CodeStreamly/Vikha/commit/0072ec042e311a93aa5625c2d15fbc3de4a83949)), closes [#260](https://github.com/CodeStreamly/Vikha/issues/260)
* **#394:** a copy on a server can let anybody in to make a workspace of their own ([2eb475e](https://github.com/CodeStreamly/Vikha/commit/2eb475e8b8af79dde3abdfebd59f0e25897cdc98)), closes [#394](https://github.com/CodeStreamly/Vikha/issues/394)


### Bug Fixes

* **#235:** a connection to the database that slept in the pool is not used again ([4981f92](https://github.com/CodeStreamly/Vikha/commit/4981f92b4d494e50bb91e0c3e142354ee9c1e095)), closes [#235](https://github.com/CodeStreamly/Vikha/issues/235)
* **#260:** the image takes pg_dump alone, without the Perl its package brings ([8b40d78](https://github.com/CodeStreamly/Vikha/commit/8b40d7852a46278e0591342c681fab9c182c4a63)), closes [#260](https://github.com/CodeStreamly/Vikha/issues/260)
* **#440:** what stands on no project asks the right on every project ([87a5d06](https://github.com/CodeStreamly/Vikha/commit/87a5d0601b87b2e84209efecb453a4b35cebaf59)), closes [#440](https://github.com/CodeStreamly/Vikha/issues/440)
* **#835:** a token request's body is read up to 16 KB only ([53cabde](https://github.com/CodeStreamly/Vikha/commit/53cabdea0f11e391fead5a1361d2c4dd8ca57596)), closes [#835](https://github.com/CodeStreamly/Vikha/issues/835)
* **#836:** the window that lets an AI client in names the address its access goes to ([98de6a2](https://github.com/CodeStreamly/Vikha/commit/98de6a204680cffa41da497a5a24dc2b85c61a28)), closes [#836](https://github.com/CodeStreamly/Vikha/issues/836)
* **#837:** a sign-in is judged by who is in a workspace now ([18a86dd](https://github.com/CodeStreamly/Vikha/commit/18a86dd236a3c4a1c84913adcd78c9557aaad8c9)), closes [#837](https://github.com/CodeStreamly/Vikha/issues/837)
* **#838:** only the person who let an AI client in gives it more rights ([857ffbb](https://github.com/CodeStreamly/Vikha/commit/857ffbbff68ef92502691fda165b18fe94e2a23b)), closes [#838](https://github.com/CodeStreamly/Vikha/issues/838)
* **#840:** refreshes asked for together are one pull, and an outside answer has a bound ([1f18693](https://github.com/CodeStreamly/Vikha/commit/1f186930ee44782e4853819480dac9b4cdee24b6)), closes [#840](https://github.com/CodeStreamly/Vikha/issues/840)
* **#841:** the type of a new task follows only a parent the asker is sent ([d6d8561](https://github.com/CodeStreamly/Vikha/commit/d6d8561ea05bc90b3c299834705c60740458530f)), closes [#841](https://github.com/CodeStreamly/Vikha/issues/841)
* **#842:** a payment names only a milestone its reader is sent ([5d14f89](https://github.com/CodeStreamly/Vikha/commit/5d14f8933c1ff19b216a8f1ede1c267a3ee8c9fb)), closes [#842](https://github.com/CodeStreamly/Vikha/issues/842)
* the queue of heavy runs writes only into a file of its own ([c567aff](https://github.com/CodeStreamly/Vikha/commit/c567affa8bcedcc3a662ba79c11ac40d0a92b581))

## [0.22.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.21.0...vikha-v0.22.0) (2026-12-29)


### Features

* **#440:** a role is a name with rights ticked in it, and a company keeps roles of its own ([0915a3b](https://github.com/CodeStreamly/Vikha/commit/0915a3b0f05ac481da85798b6978cc55de4f3fe5)), closes [#440](https://github.com/CodeStreamly/Vikha/issues/440)
* **#729:** a new project is kept in Vikha or together with a project of Jira picked in its window ([1f5fcc3](https://github.com/CodeStreamly/Vikha/commit/1f5fcc370e0b67fd03e65d217d82f3005114c494)), closes [#729](https://github.com/CodeStreamly/Vikha/issues/729)
* **#770:** one window lets an AI client into one workspace, several or all of them ([076e647](https://github.com/CodeStreamly/Vikha/commit/076e647cb69a0fc94c7cba8a5796810afe13abf9)), closes [#770](https://github.com/CodeStreamly/Vikha/issues/770)
* **#787:** the design v2026.12.27.2, where the side menu goes by projects ([a289d3f](https://github.com/CodeStreamly/Vikha/commit/a289d3fa130d44260aa64388fc13ff0ae420b079)), closes [#787](https://github.com/CodeStreamly/Vikha/issues/787) [#806](https://github.com/CodeStreamly/Vikha/issues/806) [#439](https://github.com/CodeStreamly/Vikha/issues/439) [#440](https://github.com/CodeStreamly/Vikha/issues/440) [#28](https://github.com/CodeStreamly/Vikha/issues/28) [#492](https://github.com/CodeStreamly/Vikha/issues/492) [#241](https://github.com/CodeStreamly/Vikha/issues/241)
* **#815:** an agent makes projects and keeps time off, people's cards, payments and procurements ([b402838](https://github.com/CodeStreamly/Vikha/commit/b402838723968cefa8e221320ada2e2771dfac15)), closes [#815](https://github.com/CodeStreamly/Vikha/issues/815)
* **#815:** the history of money, projects, days off and cards names the agent that made a change ([0554cb1](https://github.com/CodeStreamly/Vikha/commit/0554cb1f85f6302ea5f1f4190818af80485899fb)), closes [#815](https://github.com/CodeStreamly/Vikha/issues/815)
* **#816:** a project kept in Vikha has a key of its own, and its tasks are numbered by it ([e6e6601](https://github.com/CodeStreamly/Vikha/commit/e6e66014e217bec829a9d6fe0da31b6c60882961)), closes [#816](https://github.com/CodeStreamly/Vikha/issues/816)
* **#818:** a task opens at its key alone after the workspace's address ([5091213](https://github.com/CodeStreamly/Vikha/commit/50912134c06dd57544d8d09f0dbce155e96859f6)), closes [#818](https://github.com/CodeStreamly/Vikha/issues/818)


### Bug Fixes

* **#403:** «Problems» judges overload by a person's hours a month from Settings, as «People» does ([96076a6](https://github.com/CodeStreamly/Vikha/commit/96076a61a7b0643948618e1fbb55f16485e15db8)), closes [#403](https://github.com/CodeStreamly/Vikha/issues/403)
* **#614:** one with a single workspace is told why signing in with another account came to nothing ([e6c030f](https://github.com/CodeStreamly/Vikha/commit/e6c030f359b586ff476101281313db4be1c39451)), closes [#614](https://github.com/CodeStreamly/Vikha/issues/614)
* **#689:** why a sign-in let nobody in is said in the language of the page ([743877d](https://github.com/CodeStreamly/Vikha/commit/743877d2ccc24dba0540232618510da0138fca10)), closes [#689](https://github.com/CodeStreamly/Vikha/issues/689)
* **#690:** the updater reads a copy's version in every form Docker Compose takes ([3d7bd53](https://github.com/CodeStreamly/Vikha/commit/3d7bd53be797d38da580373b28585680ff902694)), closes [#690](https://github.com/CodeStreamly/Vikha/issues/690)
* **#793:** «Over the weekly norm» off for one project judges a person's week without its hours ([4e6de93](https://github.com/CodeStreamly/Vikha/commit/4e6de93725cbdafe0a2700e1f2ee6ab08f0a8a93)), closes [#793](https://github.com/CodeStreamly/Vikha/issues/793)
* **#822:** a problem said not to be one is told to whoever finds it in their own plan ([11f63cf](https://github.com/CodeStreamly/Vikha/commit/11f63cf306a312220b9e4220919b0448f4527e42)), closes [#822](https://github.com/CodeStreamly/Vikha/issues/822)
* a client that renews its connection twice at once, or loses the answer, stays connected ([18cd93f](https://github.com/CodeStreamly/Vikha/commit/18cd93fb7e996e5edd49c7c84fb03be1ab1a0215))
* a client whose renewed connection never reached it renews again, even the next morning ([ba01620](https://github.com/CodeStreamly/Vikha/commit/ba016207696bf76b9596c280700b3c6ce882a550))
* an agent that names what is not there is answered in a sentence ([30b60f1](https://github.com/CodeStreamly/Vikha/commit/30b60f15f73e2d35a680c49a8e45992d85a4d055))
* the gate takes a stage's exit when the stage ends, so a long run loses none ([87b9e07](https://github.com/CodeStreamly/Vikha/commit/87b9e07d223284c20f10f9ec6a5e9c5910f3e8d5))

## [0.21.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.20.0...vikha-v0.21.0) (2026-12-27)


### Features

* **#28:** a project's tasks are made, changed and commented on in the page ([84f2a8d](https://github.com/CodeStreamly/Vikha/commit/84f2a8d15ce0531eed59e7292dc18c382deaa0bd)), closes [#28](https://github.com/CodeStreamly/Vikha/issues/28)
* **#28:** an AI agent reads, makes, changes and comments on the tasks kept in Vikha ([af75f88](https://github.com/CodeStreamly/Vikha/commit/af75f88ec5d2fb9533b7d2b87d419ce94286d581)), closes [#28](https://github.com/CodeStreamly/Vikha/issues/28)
* **#28:** the server keeps the tasks of a project made in Vikha ([174a48d](https://github.com/CodeStreamly/Vikha/commit/174a48d9293e1f2717b0ca7ac34933f2dcf62cd0)), closes [#28](https://github.com/CodeStreamly/Vikha/issues/28) [#803](https://github.com/CodeStreamly/Vikha/issues/803)
* **#492:** a task kept in Vikha has a priority and labels ([946e854](https://github.com/CodeStreamly/Vikha/commit/946e85475893695bfa30d9f3fb462a6c4575f4e0)), closes [#492](https://github.com/CodeStreamly/Vikha/issues/492)
* **#777:** the design v2026.12.27, with a task made on the board and the menu in three parts ([74d1a82](https://github.com/CodeStreamly/Vikha/commit/74d1a82bbecb76293f27e3995378755245111d36)), closes [#777](https://github.com/CodeStreamly/Vikha/issues/777) [#775](https://github.com/CodeStreamly/Vikha/issues/775) [#642](https://github.com/CodeStreamly/Vikha/issues/642) [#730](https://github.com/CodeStreamly/Vikha/issues/730) [#677](https://github.com/CodeStreamly/Vikha/issues/677) [#782](https://github.com/CodeStreamly/Vikha/issues/782) [#798](https://github.com/CodeStreamly/Vikha/issues/798) [#799](https://github.com/CodeStreamly/Vikha/issues/799) [#800](https://github.com/CodeStreamly/Vikha/issues/800) [#801](https://github.com/CodeStreamly/Vikha/issues/801) [#802](https://github.com/CodeStreamly/Vikha/issues/802) [#804](https://github.com/CodeStreamly/Vikha/issues/804) [#762](https://github.com/CodeStreamly/Vikha/issues/762) [#763](https://github.com/CodeStreamly/Vikha/issues/763) [#28](https://github.com/CodeStreamly/Vikha/issues/28) [#136](https://github.com/CodeStreamly/Vikha/issues/136) [#241](https://github.com/CodeStreamly/Vikha/issues/241) [#410](https://github.com/CodeStreamly/Vikha/issues/410) [#487](https://github.com/CodeStreamly/Vikha/issues/487) [#497](https://github.com/CodeStreamly/Vikha/issues/497) [#729](https://github.com/CodeStreamly/Vikha/issues/729) [#778](https://github.com/CodeStreamly/Vikha/issues/778) [#570](https://github.com/CodeStreamly/Vikha/issues/570)


### Bug Fixes

* **#28:** a milestone goes to another project with its tasks by both rights ([06badb2](https://github.com/CodeStreamly/Vikha/commit/06badb23788768027669497dc99e4fb178c231f9)), closes [#28](https://github.com/CodeStreamly/Vikha/issues/28)
* **#797:** an agent reads the hours a month Settings gives a person, not only their week ([6c61d52](https://github.com/CodeStreamly/Vikha/commit/6c61d528dc8a683d05abadb68b6134b6ccac1604)), closes [#797](https://github.com/CodeStreamly/Vikha/issues/797)
* a character the database cannot keep is refused by its name, on the page and to an agent ([b756d21](https://github.com/CodeStreamly/Vikha/commit/b756d2157b149e75db474538489145a94c60e418))
* a language chosen on a sign-in screen keeps the theme and the folded menu ([bb4cf83](https://github.com/CodeStreamly/Vikha/commit/bb4cf83917943d8c774729bd8b87d9536a01d9bd))
* work nobody gave a day is not told as behind its plan ([2821173](https://github.com/CodeStreamly/Vikha/commit/28211732fcc583380a8321a7941297bae795bf60))

## [0.20.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.19.0...vikha-v0.20.0) (2026-12-27)


### Features

* **#269:** each person sees, limits and ends the AI clients they let in ([73d5c93](https://github.com/CodeStreamly/Vikha/commit/73d5c9390eff28dfb58b11289f41886cd0d731c2)), closes [#269](https://github.com/CodeStreamly/Vikha/issues/269) [#770](https://github.com/CodeStreamly/Vikha/issues/770)


### Bug Fixes

* **#789:** a client is answered nothing of a project until what is opened to them is kept ([20bd197](https://github.com/CodeStreamly/Vikha/commit/20bd19729818bacfc945a8209107857d65d10e35)), closes [#789](https://github.com/CodeStreamly/Vikha/issues/789)
* a paid payment is not told as due, and one with no agreed day stays with its project ([245d848](https://github.com/CodeStreamly/Vikha/commit/245d848dfdfcbcd62c8a098d30e6f287e3458499)), closes [#790](https://github.com/CodeStreamly/Vikha/issues/790) [#791](https://github.com/CodeStreamly/Vikha/issues/791) [#792](https://github.com/CodeStreamly/Vikha/issues/792) [#793](https://github.com/CodeStreamly/Vikha/issues/793) [#794](https://github.com/CodeStreamly/Vikha/issues/794) [#795](https://github.com/CodeStreamly/Vikha/issues/795) [#796](https://github.com/CodeStreamly/Vikha/issues/796) [#797](https://github.com/CodeStreamly/Vikha/issues/797)
* a person given another role keeps no more than the form shows ([90a34b6](https://github.com/CodeStreamly/Vikha/commit/90a34b6b1a840770719f3a60ac48714fd34d8c31))

## [0.19.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.18.0...vikha-v0.19.0) (2026-12-26)


### Features

* **#129:** a project's earlier name is put back, and a refused name says which project has it ([51d3d5e](https://github.com/CodeStreamly/Vikha/commit/51d3d5ef4f73f7efe9814b81e549f31493830ce3)), closes [#129](https://github.com/CodeStreamly/Vikha/issues/129)
* **#136:** a project is made in Vikha itself, with no project in the tracker ([f0547e4](https://github.com/CodeStreamly/Vikha/commit/f0547e49bb3b1cdc8af6ad04d8e22c229e834e18)), closes [#136](https://github.com/CodeStreamly/Vikha/issues/136)
* **#241:** a workspace keeps its own statuses and types of work ([8618609](https://github.com/CodeStreamly/Vikha/commit/861860914495d72fdf3d5a786b4414be13bfb84a)), closes [#241](https://github.com/CodeStreamly/Vikha/issues/241)
* **#241:** an agent reads and changes the workspace's statuses and types over MCP ([bb013be](https://github.com/CodeStreamly/Vikha/commit/bb013be45c31d039f27e760007793aa54cbc33fe)), closes [#241](https://github.com/CodeStreamly/Vikha/issues/241)
* **#241:** the settings' page adds, renames and removes the workspace's statuses and types ([ab87757](https://github.com/CodeStreamly/Vikha/commit/ab87757ed7442fac449fb426fd4a25c085acb3d4)), closes [#241](https://github.com/CodeStreamly/Vikha/issues/241)
* **#770:** one connection of an agent opens the workspaces its person chose ([377783d](https://github.com/CodeStreamly/Vikha/commit/377783d94e48518d9299ca62a80fad2a945c4ead)), closes [#770](https://github.com/CodeStreamly/Vikha/issues/770)


### Bug Fixes

* **#136:** the example deleted takes its projects out of what people see ([aa7ea0e](https://github.com/CodeStreamly/Vikha/commit/aa7ea0e6fc737ef1fb83f7d78e527443105fa82c)), closes [#136](https://github.com/CodeStreamly/Vikha/issues/136)
* **#497:** whoever makes a company is on its team, so its owner makes the first project ([6222839](https://github.com/CodeStreamly/Vikha/commit/6222839ed9053af12fec69663e6891f314446d5e)), closes [#497](https://github.com/CodeStreamly/Vikha/issues/497)
* **#564:** «Add payment» opens in a company with no payment yet ([64dd780](https://github.com/CodeStreamly/Vikha/commit/64dd7802050dd27b1b3372943c9c1ffd7e90bfac)), closes [#564](https://github.com/CodeStreamly/Vikha/issues/564)
* **#786:** a person keeps the role and the projects they are given ([d901834](https://github.com/CodeStreamly/Vikha/commit/d90183444e9bd97b856acc8007874aa7221e9a12)), closes [#786](https://github.com/CodeStreamly/Vikha/issues/786)
* a link to a record opens it, however late the plan comes ([43cda41](https://github.com/CodeStreamly/Vikha/commit/43cda41799a371d25129031523bd78230057938f))
* a migration that lets a column be empty is no breaking change ([a56abeb](https://github.com/CodeStreamly/Vikha/commit/a56abeba613ec4903d1f254cc40b3fc30a9808c1))
* an answer nobody waits for any more is let go ([3d0cb41](https://github.com/CodeStreamly/Vikha/commit/3d0cb4167bf8ada469086401f1c8f30a757eae44))
* an open page asks about a new version as soon as the person comes back to it ([8c7a815](https://github.com/CodeStreamly/Vikha/commit/8c7a815db51943fcb7364b1431abf01d7a6750cc))

## [0.18.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.17.0...vikha-v0.18.0) (2026-12-26)


### Features

* **#735:** the design v2026.12.26, where signing out says what it leaves ([a5970db](https://github.com/CodeStreamly/Vikha/commit/a5970db5a30421d15c9d051c16f2d53761c9b35e)), closes [#735](https://github.com/CodeStreamly/Vikha/issues/735) [#645](https://github.com/CodeStreamly/Vikha/issues/645) [#664](https://github.com/CodeStreamly/Vikha/issues/664) [#751](https://github.com/CodeStreamly/Vikha/issues/751) [#752](https://github.com/CodeStreamly/Vikha/issues/752) [#758](https://github.com/CodeStreamly/Vikha/issues/758) [#759](https://github.com/CodeStreamly/Vikha/issues/759) [#749](https://github.com/CodeStreamly/Vikha/issues/749) [#748](https://github.com/CodeStreamly/Vikha/issues/748) [#635](https://github.com/CodeStreamly/Vikha/issues/635) [#636](https://github.com/CodeStreamly/Vikha/issues/636) [#650](https://github.com/CodeStreamly/Vikha/issues/650) [#666](https://github.com/CodeStreamly/Vikha/issues/666) [#634](https://github.com/CodeStreamly/Vikha/issues/634) [#639](https://github.com/CodeStreamly/Vikha/issues/639) [#743](https://github.com/CodeStreamly/Vikha/issues/743) [#747](https://github.com/CodeStreamly/Vikha/issues/747) [#687](https://github.com/CodeStreamly/Vikha/issues/687) [#688](https://github.com/CodeStreamly/Vikha/issues/688) [#665](https://github.com/CodeStreamly/Vikha/issues/665) [#625](https://github.com/CodeStreamly/Vikha/issues/625) [#638](https://github.com/CodeStreamly/Vikha/issues/638) [#641](https://github.com/CodeStreamly/Vikha/issues/641) [#668](https://github.com/CodeStreamly/Vikha/issues/668) [#631](https://github.com/CodeStreamly/Vikha/issues/631) [#632](https://github.com/CodeStreamly/Vikha/issues/632) [#633](https://github.com/CodeStreamly/Vikha/issues/633) [#646](https://github.com/CodeStreamly/Vikha/issues/646) [#679](https://github.com/CodeStreamly/Vikha/issues/679) [#630](https://github.com/CodeStreamly/Vikha/issues/630) [#637](https://github.com/CodeStreamly/Vikha/issues/637) [#681](https://github.com/CodeStreamly/Vikha/issues/681) [#682](https://github.com/CodeStreamly/Vikha/issues/682) [#546](https://github.com/CodeStreamly/Vikha/issues/546) [#553](https://github.com/CodeStreamly/Vikha/issues/553) [#567](https://github.com/CodeStreamly/Vikha/issues/567) [#729](https://github.com/CodeStreamly/Vikha/issues/729)
* **#770:** an agent names the workspace it means, and every answer says which one it is of ([b1788d6](https://github.com/CodeStreamly/Vikha/commit/b1788d60425c4226e23d7825fbb151e8e006d185)), closes [#770](https://github.com/CodeStreamly/Vikha/issues/770)


### Bug Fixes

* a question about migrations counts from any documentation server connected ([5d5eab3](https://github.com/CodeStreamly/Vikha/commit/5d5eab3c66de53d4a48bb6a14cfb8f799db317aa))
* the checks that start a throwaway database take its volume away with it ([2cceacd](https://github.com/CodeStreamly/Vikha/commit/2cceacd35d9ecc0645a1b9e42fa6878d489bb625))
* the mutation stage tries again what it failed on, once its test is written ([632f862](https://github.com/CodeStreamly/Vikha/commit/632f8625cb2288343a93f4eb755108d7465775df))
* work thrown away on purpose takes its night branch from GitHub with it ([5d65dc3](https://github.com/CodeStreamly/Vikha/commit/5d65dc3f5c90a28a9cd70bb2cbc3655731cbb656))

## [0.17.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.16.0...vikha-v0.17.0) (2026-12-26)


### Features

* **#379:** the sign-in lists the names entered with Google beside them, the last used first ([4cb4a6d](https://github.com/CodeStreamly/Vikha/commit/4cb4a6d8de400ae7480a2aea974afabf913e5368)), closes [#379](https://github.com/CodeStreamly/Vikha/issues/379)
* **#764:** making a workspace no longer asks for a name and photo the account already gives ([5b37969](https://github.com/CodeStreamly/Vikha/commit/5b3796906cec6184f97a45314f46078a8d0fa6e6)), closes [#764](https://github.com/CodeStreamly/Vikha/issues/764)
* **#766:** on one's own machine the copy's own address leads to the company opened last ([aaba86d](https://github.com/CodeStreamly/Vikha/commit/aaba86dd61242f51a621de21915f6fdda6736cd1)), closes [#766](https://github.com/CodeStreamly/Vikha/issues/766)
* **#766:** what is outside every company is shown at the company's address too ([0a49fe6](https://github.com/CodeStreamly/Vikha/commit/0a49fe60949e59c4eb762f5fed60b48fc6bf6dff)), closes [#766](https://github.com/CodeStreamly/Vikha/issues/766)
* **#768:** a company that has its owner's Google account is entered with Google alone ([fc1efec](https://github.com/CodeStreamly/Vikha/commit/fc1efec3c365e3cf792641915e5ddf8004040813)), closes [#768](https://github.com/CodeStreamly/Vikha/issues/768)


### Bug Fixes

* **#237:** each workspace keeps its own owner's test of the Google sign-in and is told of no other's ([1191c54](https://github.com/CodeStreamly/Vikha/commit/1191c5420c7683617d634e1ab62454262c265cc8)), closes [#237](https://github.com/CodeStreamly/Vikha/issues/237)
* **#769:** a database away for a moment is said as such, and never ends the server ([56b9b56](https://github.com/CodeStreamly/Vikha/commit/56b9b5668e3d6445b7d30c4541d628e7c0277d45)), closes [#769](https://github.com/CodeStreamly/Vikha/issues/769)
* a night branch goes from GitHub once main has its work, whatever is being edited here ([c83e42b](https://github.com/CodeStreamly/Vikha/commit/c83e42b70c6ac74c5a748744dd99a109b23d8188))
* deleting at the address of a workspace already gone leads back to the start ([2b3951b](https://github.com/CodeStreamly/Vikha/commit/2b3951b22aef3252c1e5b183d3048b24932cd8f3))
* when a sign-in was set or a version was built is shown on the workspace's clock ([e30e4c6](https://github.com/CodeStreamly/Vikha/commit/e30e4c6a967bb56e51aef1beabdd268fdfdc7e58))

## [0.16.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.15.0...vikha-v0.16.0) (2026-12-25)


### Features

* **#417:** the owner of any workspace issues, replaces and removes its agent key on the page ([86131b9](https://github.com/CodeStreamly/Vikha/commit/86131b92a356970855fe9d44085bf422fed95584)), closes [#417](https://github.com/CodeStreamly/Vikha/issues/417)
* **#430:** the copy's Google sign-in is set up in Settings, step by step ([ce75ee8](https://github.com/CodeStreamly/Vikha/commit/ce75ee8541a31679481d6799b4c8c04efd040962)), closes [#430](https://github.com/CodeStreamly/Vikha/issues/430) [#615](https://github.com/CodeStreamly/Vikha/issues/615) [#751](https://github.com/CodeStreamly/Vikha/issues/751) [#237](https://github.com/CodeStreamly/Vikha/issues/237)
* **#474:** a new card has its kind and stage at once, and one without its criteria stops the gate ([84f8897](https://github.com/CodeStreamly/Vikha/commit/84f88978082ac4609da1fe69e9f1144ad62959f2)), closes [#474](https://github.com/CodeStreamly/Vikha/issues/474)
* **#715:** the design v2026.12.25, and problems counted as it draws them ([a225608](https://github.com/CodeStreamly/Vikha/commit/a225608385f62259e2ee3c3aaef4b481f43bc728)), closes [#715](https://github.com/CodeStreamly/Vikha/issues/715) [#610](https://github.com/CodeStreamly/Vikha/issues/610) [#465](https://github.com/CodeStreamly/Vikha/issues/465) [#307](https://github.com/CodeStreamly/Vikha/issues/307) [#466](https://github.com/CodeStreamly/Vikha/issues/466) [#265](https://github.com/CodeStreamly/Vikha/issues/265) [#553](https://github.com/CodeStreamly/Vikha/issues/553) [#748](https://github.com/CodeStreamly/Vikha/issues/748)


### Bug Fixes

* **#464:** deleting one of several workspaces speaks of that workspace alone ([244cd31](https://github.com/CodeStreamly/Vikha/commit/244cd315c202d7a3018dddb5dac698b27e722e40)), closes [#464](https://github.com/CodeStreamly/Vikha/issues/464) [#469](https://github.com/CodeStreamly/Vikha/issues/469)
* **#544:** the night updates are switched once for the whole copy, from any workspace of it ([cdbb3e7](https://github.com/CodeStreamly/Vikha/commit/cdbb3e775a38015b68e4ae4b47375910c3f3196a)), closes [#544](https://github.com/CodeStreamly/Vikha/issues/544)
* **#757:** a task read from Jira is kept only under the key of a Jira task ([6e6b235](https://github.com/CodeStreamly/Vikha/commit/6e6b235db9270cb431fcb13a5717797c83c0222b)), closes [#757](https://github.com/CodeStreamly/Vikha/issues/757)

## [0.15.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.14.0...vikha-v0.15.0) (2026-12-25)


### Features

* **#386:** the first visit to a new copy names the company and its address, no demo by itself ([2583c3a](https://github.com/CodeStreamly/Vikha/commit/2583c3a6bf64902fb82510d064e83d960fc2d116)), closes [#386](https://github.com/CodeStreamly/Vikha/issues/386)
* **#410:** a workspace reads two and more projects of one Jira ([3082eb8](https://github.com/CodeStreamly/Vikha/commit/3082eb89b67bd6b033959a986e8c9605995ce6ba)), closes [#410](https://github.com/CodeStreamly/Vikha/issues/410)
* **#709:** the copy's own address leads to the workspace's address, or shows the list ([66b72a7](https://github.com/CodeStreamly/Vikha/commit/66b72a7a036ae63545146348c0e1b86a5d71f18d)), closes [#709](https://github.com/CodeStreamly/Vikha/issues/709)
* **#710:** one line installs Vikha, asks nothing and opens it in the browser ([2a8a1ce](https://github.com/CodeStreamly/Vikha/commit/2a8a1cef6e487cace4d04928d1b9402d2145ec6c)), closes [#710](https://github.com/CodeStreamly/Vikha/issues/710)


### Bug Fixes

* **checks:** a test makes a signing key only when it signs somebody in ([c1611af](https://github.com/CodeStreamly/Vikha/commit/c1611af303abdedb0bf5dfc9398d2111e6c7ff9a))

## [0.14.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.13.2...vikha-v0.14.0) (2026-12-25)


### Features

* **#265:** a person's own row in the plan says that they chose their name here ([077e783](https://github.com/CodeStreamly/Vikha/commit/077e78346a027c7139da82d9bbcd5de4c312ecdf)), closes [#265](https://github.com/CodeStreamly/Vikha/issues/265)


### Bug Fixes

* **#253:** the demo studio has blocked tasks, one of them held from outside the plan ([a453356](https://github.com/CodeStreamly/Vikha/commit/a45335695fcda59e65aa32ec172d88b98eda75cb)), closes [#253](https://github.com/CodeStreamly/Vikha/issues/253)
* **#617:** an edit of every checks module that runs outside the sandbox asks first ([356e8e2](https://github.com/CodeStreamly/Vikha/commit/356e8e20d63fa55fd2d98387dbf119a003fac70e)), closes [#617](https://github.com/CodeStreamly/Vikha/issues/617)
* **#708:** a workspace opens at its own address whatever old session cookie the browser still sends ([59f8f9b](https://github.com/CodeStreamly/Vikha/commit/59f8f9b1fe614b16d54f942d5612786e10bc9e18)), closes [#708](https://github.com/CodeStreamly/Vikha/issues/708)
* **#711:** a person the plan sends by name alone is marked so ([6abffd2](https://github.com/CodeStreamly/Vikha/commit/6abffd2b5effdd5ccd1e16d818c80edf4483341e)), closes [#711](https://github.com/CodeStreamly/Vikha/issues/711)
* **#713:** an account in no workspace keeps the session renewed on the way ([9e856a2](https://github.com/CodeStreamly/Vikha/commit/9e856a222a235cbfe85dcbc1054fe197b788a0ef)), closes [#713](https://github.com/CodeStreamly/Vikha/issues/713)
* **access:** a project says whether it is paid to those who are sent no payments ([fd69fea](https://github.com/CodeStreamly/Vikha/commit/fd69fea458167f0313b48e111e8e30be858c1546))
* **access:** the access of a person just invited is saved at once ([14fe2c2](https://github.com/CodeStreamly/Vikha/commit/14fe2c20fb4c4f821db5dd012edff219f8142f5b))
* **checks:** the working copy is tried in the copy Docker runs, whichever folder it was installed in ([e92be4d](https://github.com/CodeStreamly/Vikha/commit/e92be4d5427214b6a858c2e863f0da12a5f36af7))
* **development:** the development copy names its own version, commit and moment by itself ([8b32403](https://github.com/CodeStreamly/Vikha/commit/8b32403d2cf0768a8ef7016c23014ad28f3d15fd))
* **settings:** a workspace with nobody on its team saves its settings ([2b1bb51](https://github.com/CodeStreamly/Vikha/commit/2b1bb513f22d32aa8486bf37c3ddcf6d3c6b27af))

## [0.13.2](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.13.1...vikha-v0.13.2) (2026-12-25)


### Bug Fixes

* **#616:** a plan is sent with every person its records name, whatever projects are open ([8cc944e](https://github.com/CodeStreamly/Vikha/commit/8cc944ee727f221ee9434bb66eed69da1518028c)), closes [#616](https://github.com/CodeStreamly/Vikha/issues/616)
* **#696:** a name of the copy's that gives no workspaces' names keeps no sign-in of every address ([d5c3404](https://github.com/CodeStreamly/Vikha/commit/d5c3404e5f4609f594afbdcfb6e03639c4006eca)), closes [#696](https://github.com/CodeStreamly/Vikha/issues/696)

## [0.13.1](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.13.0...vikha-v0.13.1) (2026-12-25)


### Bug Fixes

* **#626:** the copy-back proof sends the bodies the server takes ([d37664c](https://github.com/CodeStreamly/Vikha/commit/d37664cf5af2b490e52902722e113d3c665ff29d)), closes [#626](https://github.com/CodeStreamly/Vikha/issues/626)
* **#627:** the release merge waits for the check its own edit of the pull request starts again ([0310eea](https://github.com/CodeStreamly/Vikha/commit/0310eea2d4c68aceae8b62fc8f8760f446b19f87)), closes [#627](https://github.com/CodeStreamly/Vikha/issues/627)
* **#683:** a copy at a public name gives workspaces their addresses only when its operator asks ([5801aa7](https://github.com/CodeStreamly/Vikha/commit/5801aa7db37152d6337eba926c5fa9fc1671f6fd)), closes [#683](https://github.com/CodeStreamly/Vikha/issues/683)
* **#683:** a copy on its own machine answers at vikha.local, each workspace at its address under it ([f59e3d8](https://github.com/CodeStreamly/Vikha/commit/f59e3d89925a8b4001fd7a566ec0507c4f2ac96e)), closes [#683](https://github.com/CodeStreamly/Vikha/issues/683)
* a workspace may take the address codestreamly ([6ac602c](https://github.com/CodeStreamly/Vikha/commit/6ac602ce9f112d68ac7b70adf56415a54a9734f9))

## [0.13.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.12.2...vikha-v0.13.0) (2026-12-24)


### Features

* **#128:** every screen says when the data is old and why the last sync failed ([975281d](https://github.com/CodeStreamly/Vikha/commit/975281d38bee516cc85a8a025031881a3b44ae30)), closes [#128](https://github.com/CodeStreamly/Vikha/issues/128)
* **#129:** a renamed project keeps its payments, and the server keeps its names with history ([f784d1e](https://github.com/CodeStreamly/Vikha/commit/f784d1e4586dfbbb41b80cc7aa6f7dd146c6c6de)), closes [#129](https://github.com/CodeStreamly/Vikha/issues/129)
* **#12:** a person's card is kept in Vikha, its agreement and notes only for those they are for ([f826a29](https://github.com/CodeStreamly/Vikha/commit/f826a29f36401135038114f717e1a100bf658bbe)), closes [#12](https://github.com/CodeStreamly/Vikha/issues/12)
* **#130:** a payment's project, amount and dates change in Vikha ([2b5281b](https://github.com/CodeStreamly/Vikha/commit/2b5281b70157653d62b91564b0009eee8ff4ad67)), closes [#130](https://github.com/CodeStreamly/Vikha/issues/130)
* **#148:** an open page shows what others change, without a reload ([0d89822](https://github.com/CodeStreamly/Vikha/commit/0d89822ed1500e2e5e4941f3afcaa08cdc1b2d4f)), closes [#428](https://github.com/CodeStreamly/Vikha/issues/428) [#148](https://github.com/CodeStreamly/Vikha/issues/148)
* **#148:** the server tells an open page that something its person may see changed ([8406e57](https://github.com/CodeStreamly/Vikha/commit/8406e57cfcfa5cc6f813a88012cf5fe2f7bcae2a)), closes [#148](https://github.com/CodeStreamly/Vikha/issues/148)
* **#237:** a client on trial is tried by a sign-in, and one that passes is in use at once ([22a61a0](https://github.com/CodeStreamly/Vikha/commit/22a61a05d827a62e960b64df48a0faee5f480527)), closes [#237](https://github.com/CodeStreamly/Vikha/issues/237)
* **#237:** a copy's own Google client is set, replaced or removed with no restart ([a90f4b8](https://github.com/CodeStreamly/Vikha/commit/a90f4b8c887af6ac42775f3e21a9c6f5ef833cd1)), closes [#237](https://github.com/CodeStreamly/Vikha/issues/237)
* **#237:** the copy's owner puts a Google client on trial, replaces it and removes it ([e086d32](https://github.com/CodeStreamly/Vikha/commit/e086d326ee8b1027588f02315b8a31112790ae28)), closes [#237](https://github.com/CodeStreamly/Vikha/issues/237)
* **#237:** the server can sign a copy's people in with the copy's own Google client ([05ec0ae](https://github.com/CodeStreamly/Vikha/commit/05ec0ae5f32a53b51552383cd3c04cde39804963)), closes [#237](https://github.com/CodeStreamly/Vikha/issues/237)
* **#245:** an AI agent works in the workspace it was allowed in ([8f595aa](https://github.com/CodeStreamly/Vikha/commit/8f595aa844af20be3a8d022a1808f3608eade476)), closes [#245](https://github.com/CodeStreamly/Vikha/issues/245)
* **#246:** the page opens an invitation's link and signs the person in to its workspace ([a4ec9f2](https://github.com/CodeStreamly/Vikha/commit/a4ec9f2a573e325fb2acb0b652108aff484e6653)), closes [#246](https://github.com/CodeStreamly/Vikha/issues/246)
* **#246:** the server invites a person by a link that lets in one proven address, once ([ef06b52](https://github.com/CodeStreamly/Vikha/commit/ef06b5292bf4ad70d41cb2efeea59c2c91eed87f)), closes [#246](https://github.com/CodeStreamly/Vikha/issues/246)
* **#251:** an agent reads only the part of the plan it asks for ([4419d39](https://github.com/CodeStreamly/Vikha/commit/4419d397ee75476a0be8deacb0731d06fecb28bf)), closes [#251](https://github.com/CodeStreamly/Vikha/issues/251)
* **#253:** a blocked task says what blocks it ([1f68604](https://github.com/CodeStreamly/Vikha/commit/1f686044f6331b79ec2d17d45e22e9c8bce04ef8)), closes [#253](https://github.com/CodeStreamly/Vikha/issues/253)
* **#254:** the page and an agent see the same list of problems ([27d7a3d](https://github.com/CodeStreamly/Vikha/commit/27d7a3d69750c9b5d8f16bc1888c64a34a8324bf)), closes [#254](https://github.com/CodeStreamly/Vikha/issues/254)
* **#255:** an agent reads the team over MCP ([ec9b05f](https://github.com/CodeStreamly/Vikha/commit/ec9b05f087c6dcb273b6224989867fafb743d0d8)), closes [#255](https://github.com/CodeStreamly/Vikha/issues/255)
* **#260:** a workspace or one project is exported to a file ([bd79c08](https://github.com/CodeStreamly/Vikha/commit/bd79c08b20322591995d6e0e110196034da466ae)), closes [#260](https://github.com/CodeStreamly/Vikha/issues/260)
* **#261:** the README shows how light a copy is, measured for each release ([dfca503](https://github.com/CodeStreamly/Vikha/commit/dfca503801d3d042092031770bf8e25befc93b26)), closes [#261](https://github.com/CodeStreamly/Vikha/issues/261)
* **#267:** members known by e-mail only are in Team and access, and their rights change there ([1c93b48](https://github.com/CodeStreamly/Vikha/commit/1c93b480c0dfa997925dcea3336ef378a32f9e47)), closes [#267](https://github.com/CodeStreamly/Vikha/issues/267)
* **#269:** every connected AI client is listed by its own name, and a new one appears by itself ([0dc5f28](https://github.com/CodeStreamly/Vikha/commit/0dc5f2823cab98280f6b2e113039a47863d68469)), closes [#269](https://github.com/CodeStreamly/Vikha/issues/269)
* **#297:** the page counts a person's load by the shared domain's rule ([124472c](https://github.com/CodeStreamly/Vikha/commit/124472c21e9f11fa4a1000125d2cd8339a697e09)), closes [#297](https://github.com/CodeStreamly/Vikha/issues/297)
* **#311:** a person who signs in is back on the page they started from ([fb641a9](https://github.com/CodeStreamly/Vikha/commit/fb641a9d94d9a415da8b138a7bf0a3b8a68b71b5)), closes [#311](https://github.com/CodeStreamly/Vikha/issues/311)
* **#327:** the page and an agent count earned value, the critical path and lateness alike ([25c883b](https://github.com/CodeStreamly/Vikha/commit/25c883b50902d28d51edc0f521e9e650cb68ecc6)), closes [#327](https://github.com/CodeStreamly/Vikha/issues/327)
* **#338:** every member's help menu follows where the owner sends problems ([845b1e5](https://github.com/CodeStreamly/Vikha/commit/845b1e56824e1bb21626fc12fb1a6954a308d9ea)), closes [#338](https://github.com/CodeStreamly/Vikha/issues/338)
* **#358:** a new workspace asks its name, and one with no tracker leads to connecting it ([2c9c249](https://github.com/CodeStreamly/Vikha/commit/2c9c2493e57e8f82d1a32633abfd0cf176662697)), closes [#358](https://github.com/CodeStreamly/Vikha/issues/358) [#362](https://github.com/CodeStreamly/Vikha/issues/362) [#377](https://github.com/CodeStreamly/Vikha/issues/377) [#378](https://github.com/CodeStreamly/Vikha/issues/378) [#268](https://github.com/CodeStreamly/Vikha/issues/268) [#374](https://github.com/CodeStreamly/Vikha/issues/374)
* **#374:** a copy on the Edge channel gets every change on main, with no release ([5a0729e](https://github.com/CodeStreamly/Vikha/commit/5a0729ef5f937d1144e6a0af7e0855a08a5ea1f2)), closes [#374](https://github.com/CodeStreamly/Vikha/issues/374)
* **#379:** each name entered into a local copy is its own person with its own workspace ([828da6d](https://github.com/CodeStreamly/Vikha/commit/828da6d5311ce5b976291d0111cdcd9547a42d52)), closes [#379](https://github.com/CodeStreamly/Vikha/issues/379)
* **#379:** the sign-in page lists the copy's names, and a new one beside them ([703e4a1](https://github.com/CodeStreamly/Vikha/commit/703e4a18f1ed983560f92f7fcec2b96953df0474)), closes [#379](https://github.com/CodeStreamly/Vikha/issues/379)
* **#381:** the owner deletes the workspace or its example, and each address says where one is ([56b9042](https://github.com/CodeStreamly/Vikha/commit/56b9042af074caf2932a3ab5ff616b594cce10b6)), closes [#386](https://github.com/CodeStreamly/Vikha/issues/386) [#385](https://github.com/CodeStreamly/Vikha/issues/385) [#392](https://github.com/CodeStreamly/Vikha/issues/392) [#308](https://github.com/CodeStreamly/Vikha/issues/308) [#266](https://github.com/CodeStreamly/Vikha/issues/266) [#381](https://github.com/CodeStreamly/Vikha/issues/381)
* **#385:** every workspace has an address of its own, chosen or made from its name ([0777f53](https://github.com/CodeStreamly/Vikha/commit/0777f5383c7a9e768458a797c65a1597bba8df3b)), closes [#385](https://github.com/CodeStreamly/Vikha/issues/385)
* **#385:** the server answers each workspace at an address of its own ([40e20f9](https://github.com/CodeStreamly/Vikha/commit/40e20f9ff19eaf31eff34088fc4fe0e1f1bc7f2d)), closes [#385](https://github.com/CodeStreamly/Vikha/issues/385)
* **#386:** a workspace is made in a few steps, with the design v2026.12.22.4 ([34c83e4](https://github.com/CodeStreamly/Vikha/commit/34c83e48d0c5b11b90c2811c067bf3b6c55327a9)), closes [#386](https://github.com/CodeStreamly/Vikha/issues/386) [#451](https://github.com/CodeStreamly/Vikha/issues/451) [#432](https://github.com/CodeStreamly/Vikha/issues/432)
* **#386:** the owner deletes the example, and what people added stays ([5775f52](https://github.com/CodeStreamly/Vikha/commit/5775f529ab368ceb8f03cbfd87901b0df1cd1a13)), closes [#386](https://github.com/CodeStreamly/Vikha/issues/386)
* **#387:** the owner changes the workspace's name, icon and address, and old links lead on ([f926fcb](https://github.com/CodeStreamly/Vikha/commit/f926fcba2861a7ca27ac77b3b27d279824f17c18)), closes [#387](https://github.com/CodeStreamly/Vikha/issues/387)
* **#388:** a person in several workspaces picks one after signing in ([b05478f](https://github.com/CodeStreamly/Vikha/commit/b05478fcc0e132910d87c441af8cc43e150a27ee)), closes [#388](https://github.com/CodeStreamly/Vikha/issues/388)
* **#388:** an account in no workspace signs out, and an empty copy on the internet asks to sign in ([91d32cd](https://github.com/CodeStreamly/Vikha/commit/91d32cddc0b1a82899bea8f7bb80dc5a2ce7523c)), closes [#388](https://github.com/CodeStreamly/Vikha/issues/388)
* **#388:** an invitation waits on the list of workspaces, and an account in none is told so ([b0559c7](https://github.com/CodeStreamly/Vikha/commit/b0559c7feb88d61919a9b3f3ca733f5d65d8c219)), closes [#388](https://github.com/CodeStreamly/Vikha/issues/388)
* **#393:** who makes or joins a workspace says how their teammates see them ([03614e6](https://github.com/CodeStreamly/Vikha/commit/03614e69a142267f47d611340b5b5a937ede82a0)), closes [#393](https://github.com/CodeStreamly/Vikha/issues/393)
* **#421:** every screen opens on a phone, and each person is offered what they may do ([6423895](https://github.com/CodeStreamly/Vikha/commit/6423895d390fa2e122ad0d740f8be76f5cc7d694)), closes [#465](https://github.com/CodeStreamly/Vikha/issues/465) [#453](https://github.com/CodeStreamly/Vikha/issues/453) [#455](https://github.com/CodeStreamly/Vikha/issues/455) [#456](https://github.com/CodeStreamly/Vikha/issues/456) [#457](https://github.com/CodeStreamly/Vikha/issues/457) [#459](https://github.com/CodeStreamly/Vikha/issues/459) [#421](https://github.com/CodeStreamly/Vikha/issues/421)
* **#423:** time off is asked for in Vikha, and who may edit it decides ([f3e3f01](https://github.com/CodeStreamly/Vikha/commit/f3e3f01acc04789a2f574c1c71b6e05e6e452cb0)), closes [#423](https://github.com/CodeStreamly/Vikha/issues/423)
* **#424:** each person has their own working week, and their load is counted from it ([f187580](https://github.com/CodeStreamly/Vikha/commit/f18758028dae22c28c75a5257523b3b0ba9d8be0)), closes [#424](https://github.com/CodeStreamly/Vikha/issues/424)
* **#425:** public holidays follow each person's country ([41dae23](https://github.com/CodeStreamly/Vikha/commit/41dae23c50e1156551ec134421f7b302612cc7c1)), closes [#425](https://github.com/CodeStreamly/Vikha/issues/425)
* **#426:** a person sees how many days of leave they have left this year ([21ea12f](https://github.com/CodeStreamly/Vikha/commit/21ea12f9692198b7e5a5554ab235f0ad9ff1d73d)), closes [#426](https://github.com/CodeStreamly/Vikha/issues/426)
* **#427:** a waiting request follows its event in the team's calendar ([26ad6f8](https://github.com/CodeStreamly/Vikha/commit/26ad6f88fff2c611a4c47631ec18fbee866a5468)), closes [#427](https://github.com/CodeStreamly/Vikha/issues/427)
* **#427:** approved time off is shown in the team's calendar, and what differs there is put right ([ccb12a8](https://github.com/CodeStreamly/Vikha/commit/ccb12a81be73dc66c538f4df5afa7d07f1cd6965)), closes [#427](https://github.com/CodeStreamly/Vikha/issues/427)
* **#427:** the team's calendar is connected in the workspace's settings with a Google account ([2f77ac3](https://github.com/CodeStreamly/Vikha/commit/2f77ac3f6a00aaf617d937193944c47eda40fc60)), closes [#427](https://github.com/CodeStreamly/Vikha/issues/427)
* **#427:** what is written in the team's calendar comes to Vikha as a request ([4720061](https://github.com/CodeStreamly/Vikha/commit/47200615695fd91a6215f411510bc0e64dbeaee2)), closes [#427](https://github.com/CodeStreamly/Vikha/issues/427)
* **#433:** a link to a page of the plan opens that page after a sign-in ([a1dda8e](https://github.com/CodeStreamly/Vikha/commit/a1dda8e83d0c4abdd445cbbcfc47db3dd13f14f3)), closes [#433](https://github.com/CodeStreamly/Vikha/issues/433)
* **#434:** a person sets the name and photo their teammates see ([674b631](https://github.com/CodeStreamly/Vikha/commit/674b6315ac73e270c903b5be23752e9d4e76351e)), closes [#393](https://github.com/CodeStreamly/Vikha/issues/393) [#434](https://github.com/CodeStreamly/Vikha/issues/434)
* **#444:** closed work raises no problem, and late money is no debt until somebody says so ([f75a917](https://github.com/CodeStreamly/Vikha/commit/f75a91779c4182cc28de0f587820e5d6f1ce88ca)), closes [#444](https://github.com/CodeStreamly/Vikha/issues/444)
* **#444:** the team decides what is not a problem, and the list holds only what needs action ([77b9deb](https://github.com/CodeStreamly/Vikha/commit/77b9deb93fb0a8e1efb4d1026e375869ed506410)), closes [#444](https://github.com/CodeStreamly/Vikha/issues/444)
* **#461:** somebody signed in joins by an invitation on a screen of its own ([780c184](https://github.com/CodeStreamly/Vikha/commit/780c1845137b26c6bd50fbc0d70ab6b9e924297f)), closes [#466](https://github.com/CodeStreamly/Vikha/issues/466) [#461](https://github.com/CodeStreamly/Vikha/issues/461)
* **#474:** a pull names the open tasks out of shape or without label, milestone or epic ([0b2d356](https://github.com/CodeStreamly/Vikha/commit/0b2d356331293428e7b31e3949f857f8a910eaa8)), closes [#474](https://github.com/CodeStreamly/Vikha/issues/474)
* **#603:** unfinished work goes to GitHub each evening on night branches, never to main ([b7db6f5](https://github.com/CodeStreamly/Vikha/commit/b7db6f57fbd139bd28e48a4a6e02a2d78bec10ee)), closes [#603](https://github.com/CodeStreamly/Vikha/issues/603)


### Bug Fixes

* **#354:** a browser holds a bounded number of sign-ins ([cb6d60b](https://github.com/CodeStreamly/Vikha/commit/cb6d60bb9ef8527f4fb094b3c021ff9c0525c830)), closes [#354](https://github.com/CodeStreamly/Vikha/issues/354)
* **#355:** signing in again with an account ends its earlier session ([a1ed805](https://github.com/CodeStreamly/Vikha/commit/a1ed80595ba59d98f029a250cc61c6301159ae92)), closes [#355](https://github.com/CodeStreamly/Vikha/issues/355)
* **#356:** the mutation stage names only the lines a change touched ([b23b5d5](https://github.com/CodeStreamly/Vikha/commit/b23b5d5e8e5799eb8e8a935ad2de929734eb7861)), closes [#356](https://github.com/CodeStreamly/Vikha/issues/356)
* **#370:** a new copy's .env sets no tracker, so the page sets the team's own ([ee84176](https://github.com/CodeStreamly/Vikha/commit/ee84176362edb61002dba7161fb613ebd07b1d32)), closes [#370](https://github.com/CodeStreamly/Vikha/issues/370)
* **#371:** a name sign-in holds only in the copy that took it; a copy installed anew asks again ([99a9094](https://github.com/CodeStreamly/Vikha/commit/99a909464b349aecacac874ecf61ba428435562c)), closes [#371](https://github.com/CodeStreamly/Vikha/issues/371)
* **#374:** the night on Edge waits for a breaking release, and a copy on Stable starts no edge build ([1ea351a](https://github.com/CodeStreamly/Vikha/commit/1ea351a982b6be81c5cd9a2f14d14165aa31776e)), closes [#374](https://github.com/CodeStreamly/Vikha/issues/374)
* **#375:** a copy brought back from an older release's folder is moved on by the upgrade ([b2353cc](https://github.com/CodeStreamly/Vikha/commit/b2353cce78127c13cd6a3b8ecf42346adae71664)), closes [#375](https://github.com/CodeStreamly/Vikha/issues/375)
* **#376:** the dropped-connection test ends only its own role's connections ([5d42c1d](https://github.com/CodeStreamly/Vikha/commit/5d42c1d878667ca4ff589f46498a819effa25d27)), closes [#376](https://github.com/CodeStreamly/Vikha/issues/376)
* **#380:** the registry's clean-up ends well while no edge build is old enough to go ([27e01a6](https://github.com/CodeStreamly/Vikha/commit/27e01a680020e05ac9e58b311e069c4e86a4ee64)), closes [#380](https://github.com/CodeStreamly/Vikha/issues/380)
* **#382:** a copy opened over http moves to https, and entering says why it was not kept ([d341549](https://github.com/CodeStreamly/Vikha/commit/d34154915362fb6cd0abff0cadd9680a35e01fbd)), closes [#382](https://github.com/CodeStreamly/Vikha/issues/382)
* **#383:** a name leaves the sign-in's list with its deleted workspace ([cd55424](https://github.com/CodeStreamly/Vikha/commit/cd5542442294271af0a61c93377b1aaea6b5c90c)), closes [#383](https://github.com/CodeStreamly/Vikha/issues/383)
* **#400:** a copy that tried a build made on its machine updates by the button again ([373fad4](https://github.com/CodeStreamly/Vikha/commit/373fad4be74cbaf658f2bd55c3515af8a99ffc0e)), closes [#400](https://github.com/CodeStreamly/Vikha/issues/400)
* **#401:** an update keeps what a team set in its copy's compose files ([a5f9a3b](https://github.com/CodeStreamly/Vikha/commit/a5f9a3b49da9f758158d482beadebab0f3e90996)), closes [#401](https://github.com/CodeStreamly/Vikha/issues/401)
* **#404:** money is recorded only on a payment of a project its person sees ([ee80d32](https://github.com/CodeStreamly/Vikha/commit/ee80d32786b557252164b26066bc28d68c1af068)), closes [#404](https://github.com/CodeStreamly/Vikha/issues/404)
* **#405:** the plan's notes about payments go only to one who sees the money of every project ([121db82](https://github.com/CodeStreamly/Vikha/commit/121db82ab937b9a6e2c863811d07921734d4714e)), closes [#405](https://github.com/CodeStreamly/Vikha/issues/405)
* **#406:** a redraw keeps the plan refreshed or saved since the page opened, and its members ([8b126f3](https://github.com/CodeStreamly/Vikha/commit/8b126f3f4cd28f6231b4442a21fd2ff794b5976e)), closes [#406](https://github.com/CodeStreamly/Vikha/issues/406)
* **#407:** a copy with an agent connected stops by itself, five seconds after it is told to ([f71d1eb](https://github.com/CodeStreamly/Vikha/commit/f71d1ebcc2c54d8530eb64e7ddc620ef50d19ac8)), closes [#407](https://github.com/CodeStreamly/Vikha/issues/407)
* **#408:** a client that leaves before its answer ends is not reported as an error ([8a2182f](https://github.com/CodeStreamly/Vikha/commit/8a2182f990de889f26790243f48c1c7215f3d343)), closes [#408](https://github.com/CodeStreamly/Vikha/issues/408)
* **#418:** the consent window says who is signed in, whose access the agent gets ([a95e097](https://github.com/CodeStreamly/Vikha/commit/a95e0977ac72e44c70f0101656b3e224abf85d97)), closes [#418](https://github.com/CodeStreamly/Vikha/issues/418)
* **#419:** an agent's delete link opens the workspace the agent works in ([6dfcba9](https://github.com/CodeStreamly/Vikha/commit/6dfcba93dfc8c7ded02ca47f60f5a4e87843433b)), closes [#419](https://github.com/CodeStreamly/Vikha/issues/419)
* **#420:** trying the working tree in a copy leaves its night update as the team set it ([55e9216](https://github.com/CodeStreamly/Vikha/commit/55e9216cc0a5b109f4a5795e345d2afb8601e057)), closes [#420](https://github.com/CodeStreamly/Vikha/issues/420)
* **#422:** an error from a service names only its server, a time off note goes to who may see it ([cba6e34](https://github.com/CodeStreamly/Vikha/commit/cba6e348d442f4cde4f3dbe987712d01ee472a0d)), closes [#422](https://github.com/CodeStreamly/Vikha/issues/422)
* **#436:** a member's plan names only the people and tasks they see ([a063bd4](https://github.com/CodeStreamly/Vikha/commit/a063bd4de577705219d123a57e34b28b58ea0871)), closes [#436](https://github.com/CodeStreamly/Vikha/issues/436)
* **#438:** the copy's mark names its first workspace ([f2863fd](https://github.com/CodeStreamly/Vikha/commit/f2863fd30b881ba6e9d06bd0cca48e4cd2bf0693)), closes [#438](https://github.com/CodeStreamly/Vikha/issues/438)
* **#450:** invoice tasks are on the plan only with the money area ([1d4b8e2](https://github.com/CodeStreamly/Vikha/commit/1d4b8e27d919e5e42c699d15c632699740b6471f)), closes [#450](https://github.com/CodeStreamly/Vikha/issues/450)
* **#452:** a payment's and a procurement's history names only what its reader sees ([352a98d](https://github.com/CodeStreamly/Vikha/commit/352a98d88c9741c961192a309e296594a4d9b1c7)), closes [#452](https://github.com/CodeStreamly/Vikha/issues/452)
* **#454:** who allowed a client is told only to one who may see the workspace's people ([125cf03](https://github.com/CodeStreamly/Vikha/commit/125cf034d697db79e7b68863bad47d14e7dbfbf2)), closes [#454](https://github.com/CodeStreamly/Vikha/issues/454)
* **#458:** a payment's history keeps the receipt each change was of ([2e0018b](https://github.com/CodeStreamly/Vikha/commit/2e0018b2655b3abf436fcd59218da6a54ed107e0)), closes [#458](https://github.com/CodeStreamly/Vikha/issues/458)
* **#462:** whose hours and when are told only with the load right ([8d6dbf9](https://github.com/CodeStreamly/Vikha/commit/8d6dbf9a1a509caf878fcd39ffbd4f9a2cb30f41)), closes [#462](https://github.com/CodeStreamly/Vikha/issues/462)
* **#463:** entries a save does not see stay as kept, whatever is sent in their place ([3be0827](https://github.com/CodeStreamly/Vikha/commit/3be0827bdb292941f8dad06999fc1e86ffc02f58)), closes [#463](https://github.com/CodeStreamly/Vikha/issues/463)
* **#463:** the settings name only the projects and people their reader sees ([d199d12](https://github.com/CodeStreamly/Vikha/commit/d199d122c3e38b1753cbe0a0d8315898a820e067)), closes [#463](https://github.com/CodeStreamly/Vikha/issues/463)
* **#470:** a fee is saved only by a person who sees every project it stands on ([93a5664](https://github.com/CodeStreamly/Vikha/commit/93a566414dd9ba46a2074287482a59015f7761ca)), closes [#470](https://github.com/CodeStreamly/Vikha/issues/470)
* **#471:** on a copy on a server only its owner updates it and changes its channel ([fb00167](https://github.com/CodeStreamly/Vikha/commit/fb001675a349c72163c696a26c8d19f34ddb235e)), closes [#471](https://github.com/CodeStreamly/Vikha/issues/471)
* **#471:** on a server only the copy's owner makes workspaces, and the page offers it to nobody else ([0d705a7](https://github.com/CodeStreamly/Vikha/commit/0d705a7616d41a37a9e8d9e6fbf3b98e3b9f8cf3)), closes [#471](https://github.com/CodeStreamly/Vikha/issues/471)
* **#473:** who joins by an invitation's link is the one its workspace opens for ([6d9e320](https://github.com/CodeStreamly/Vikha/commit/6d9e320d1f227a596e5174c42faa753e424c6316)), closes [#473](https://github.com/CodeStreamly/Vikha/issues/473)
* **#475:** a save by a person limited to some projects leaves the workspace's own settings as kept ([f45ddbc](https://github.com/CodeStreamly/Vikha/commit/f45ddbc82270f9f47e11727836fa6b3552eeac2a)), closes [#475](https://github.com/CodeStreamly/Vikha/issues/475)
* **#475:** what is the whole workspace's is decided only by a person who sees every project ([15bc962](https://github.com/CodeStreamly/Vikha/commit/15bc962497b92d9a4058b4a5c4d4c64b2b227304)), closes [#475](https://github.com/CodeStreamly/Vikha/issues/475)
* **#542:** one who sees only some projects gives theirs no name that reads as another project's id ([ec20691](https://github.com/CodeStreamly/Vikha/commit/ec206910836e06a5d0f7178df217598ea33e3ba2)), closes [#542](https://github.com/CodeStreamly/Vikha/issues/542)
* **#543:** a renamed project keeps an old name only when no other project has the name or its id ([4c99d09](https://github.com/CodeStreamly/Vikha/commit/4c99d09d4f43b8d96d5156867e915428e8e5c4ef)), closes [#543](https://github.com/CodeStreamly/Vikha/issues/543)
* **#602:** a project keeps the name it leaves only when its person could give it by hand ([6633fc8](https://github.com/CodeStreamly/Vikha/commit/6633fc85d9c875e4badcbeb57c60e5d2bcebecd0)), closes [#602](https://github.com/CodeStreamly/Vikha/issues/602)
* **#604:** git is told each copy's own folders, and a copy that holds another repository waits ([1c94175](https://github.com/CodeStreamly/Vikha/commit/1c9417522f9bd61feaca881755523865b0726938)), closes [#604](https://github.com/CodeStreamly/Vikha/issues/604)
* **#608:** a compaction keeps the answers the owner chose in a question window ([330a380](https://github.com/CodeStreamly/Vikha/commit/330a38030dc7b0d6f85217f35d0f2933fc541e83)), closes [#608](https://github.com/CodeStreamly/Vikha/issues/608)
* a copy whose key no longer opens its sign-in client reports it once for each reading ([f842781](https://github.com/CodeStreamly/Vikha/commit/f84278154829940bdbd382b26654ce1222c7a56f))
* a new account on a local copy gets a workspace of its own, as a new name does ([1a3ee38](https://github.com/CodeStreamly/Vikha/commit/1a3ee389efdd827f4b7f19aeee7defbee8934ab8))
* a part of the plan leaves the server only once it has a rule for who sees it ([dd98c71](https://github.com/CodeStreamly/Vikha/commit/dd98c71489d5fede7a362d61443e9f2a1c787e77))
* a person Google gives no name, or spaces alone, is named by their address ([b2cc7d8](https://github.com/CodeStreamly/Vikha/commit/b2cc7d8180e9512967d6ec9ff72d8dcc35f48811))
* a person signs in on the consent window and is back on the same request ([7a4bf04](https://github.com/CodeStreamly/Vikha/commit/7a4bf04792f58e0aadf96a885fac1a590aadb14a))
* a restored database keeps the privileges its migrations set ([5803882](https://github.com/CodeStreamly/Vikha/commit/5803882663078c8e50a793209cf9d3db981c6170))
* a rewritten route, a comment's words and a constraint put back are no breaking change ([63ec82b](https://github.com/CodeStreamly/Vikha/commit/63ec82ba9972cc3f43a518eecf92056e05c1dce3))
* a seal that does not open is refused in the sealer's own words ([e0a9051](https://github.com/CodeStreamly/Vikha/commit/e0a90511ddc9a8b524de02b2c01e6e87efbe5c54))
* a sign-in stays kept however many workspaces it enters ([4aea018](https://github.com/CodeStreamly/Vikha/commit/4aea01872b7f3af341c9725839437b81235161b1))
* a signed-out browser on a server is told the copy is empty only when it holds no workspace ([eda96f4](https://github.com/CodeStreamly/Vikha/commit/eda96f44365537450b2cb6cb79a2519a1395a3e2))
* a workspace is added in a copy whose first one was deleted ([de4fbf4](https://github.com/CodeStreamly/Vikha/commit/de4fbf4ad8501d1b62c1183043fcbb66f0f2901b))
* on a copy on its own machine every workspace reaches the copy's updates ([488e87d](https://github.com/CodeStreamly/Vikha/commit/488e87d7f8fcb264f4541367d07f19468eee2621))
* signing in with Google asks which account to use ([e2c0ba4](https://github.com/CodeStreamly/Vikha/commit/e2c0ba461bb69adae493845b7b7624edfcdcfc33))
* **tasks:** the task copy quotes an issue a stranger filed ([fa30262](https://github.com/CodeStreamly/Vikha/commit/fa3026235f4cc4bd9f4e1eb9e45545bb0a4ad5af))
* the app reads a copy's team and payments files on Linux ([e9b0aeb](https://github.com/CodeStreamly/Vikha/commit/e9b0aeba4f112ea3a9f6186bc119aa4ff2e54c0d))
* the check of a copy brought back gives the reason a procurement needs ([3e56f96](https://github.com/CodeStreamly/Vikha/commit/3e56f96fe4eb34828e66cf2ef25809e28d8051e1))
* the check of a copy brought back installs the example files again ([2788633](https://github.com/CodeStreamly/Vikha/commit/278863337cdd4f84a27dc44e12689c357a494618))
* the design clone is pulled when its own hooks folder is set in its config ([58788f0](https://github.com/CodeStreamly/Vikha/commit/58788f03acf803b5fa047d96d5167b92891fbd3f))
* the history guard refuses git clean, a dropped stash and a branch deleted or moved by force ([f311e78](https://github.com/CodeStreamly/Vikha/commit/f311e7885ebd2f076180215a0b276f0f2b88511a))
* the migration guard reads a path whatever the case of its letters ([8621f69](https://github.com/CodeStreamly/Vikha/commit/8621f695261029cea492e564cde4dddd883bdc65))
* the mutation stage reads the report its run wrote, whatever the clock says ([b6a1c72](https://github.com/CodeStreamly/Vikha/commit/b6a1c7205f8eb9f0f3c3c1adfd1a8d947c00d0bb))
* the plan's own dates count only what its reader sees ([971f186](https://github.com/CodeStreamly/Vikha/commit/971f186275db064fb349230cfc3fe52cacbc2661))
* the reason of a refused Google sign-in shows beside the entry by name ([2a4dd03](https://github.com/CodeStreamly/Vikha/commit/2a4dd0337e00a4697406bd0777a862bee3d708d2))
* the reason of a sign-in refused after the workspace switcher leaves the address ([c782030](https://github.com/CodeStreamly/Vikha/commit/c7820308d4fda8a2678aa8c9c621246ae594df75)), closes [#453](https://github.com/CodeStreamly/Vikha/issues/453)

## [0.12.2](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.12.1...vikha-v0.12.2) (2026-12-20)


### Bug Fixes

* **#366:** an install agent asks its four questions as step 0, before any change ([4f7b785](https://github.com/CodeStreamly/Vikha/commit/4f7b785ad4696604a33f7e2a25501d417fc7f100)), closes [#366](https://github.com/CodeStreamly/Vikha/issues/366)

## [0.12.1](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.12.0...vikha-v0.12.1) (2026-12-20)


### Bug Fixes

* **#366:** an install agent installs only, then opens the address ([45ea8ba](https://github.com/CodeStreamly/Vikha/commit/45ea8ba7d827dfd24939f1f3533c002301f77ab7)), closes [#366](https://github.com/CodeStreamly/Vikha/issues/366)
* **#366:** the install agent finds old copies on the disk and offers each as an answer ([19dff39](https://github.com/CodeStreamly/Vikha/commit/19dff396f30529aa8a90e65605ed02f27bfa8d63)), closes [#366](https://github.com/CodeStreamly/Vikha/issues/366)

## [0.12.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.11.1...vikha-v0.12.0) (2026-12-20)


### Features

* **#366:** an install agent asks where, new or restore, the address and the port ([95c82c9](https://github.com/CodeStreamly/Vikha/commit/95c82c9bd479d86abf60520662daa3566be2ab73)), closes [#366](https://github.com/CodeStreamly/Vikha/issues/366)


### Bug Fixes

* **#366:** a secret brought from an old copy is the person's alone from the moment it is written ([fcf8e5b](https://github.com/CodeStreamly/Vikha/commit/fcf8e5b41c00dd01d1e1b4a9b31de3b2c7498dcc)), closes [#366](https://github.com/CodeStreamly/Vikha/issues/366)

## [0.11.1](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.11.0...vikha-v0.11.1) (2026-12-20)


### Bug Fixes

* **#364:** a copy keeps the key that seals its tokens in its folder and puts it back at every start ([726b157](https://github.com/CodeStreamly/Vikha/commit/726b157cffa2cf40defc8932ad343036c06f2054)), closes [#364](https://github.com/CodeStreamly/Vikha/issues/364)
* **#364:** the app's own user reads and writes the key in its volume, never root ([dd307b0](https://github.com/CodeStreamly/Vikha/commit/dd307b04a8c4f638216f84135f8681ba0b6649e7)), closes [#364](https://github.com/CodeStreamly/Vikha/issues/364)
* **#364:** the key's copy follows no link the app left in its volume ([1e84e70](https://github.com/CodeStreamly/Vikha/commit/1e84e700e7779937eb35f804ee8bb6ae79ccb25d)), closes [#364](https://github.com/CodeStreamly/Vikha/issues/364)

## [0.11.0](https://github.com/CodeStreamly/Vikha/compare/vikha-v0.10.0...vikha-v0.11.0) (2026-12-20)


### Features

* **#11:** members and roles inside a workspace, and the server sends only what a person may see ([bac29c4](https://github.com/CodeStreamly/Vikha/commit/bac29c41a384cbe84fbc1b65ed423955bb9c8191)), closes [#11](https://github.com/CodeStreamly/Vikha/issues/11)
* **#238:** a local copy is entered by name, and one on the internet signs in with google only ([8bb5af5](https://github.com/CodeStreamly/Vikha/commit/8bb5af553918f8db21332d422557512ee03e4dc0)), closes [#263](https://github.com/CodeStreamly/Vikha/issues/263) [#238](https://github.com/CodeStreamly/Vikha/issues/238) [#263](https://github.com/CodeStreamly/Vikha/issues/263)
* **#244:** each workspace keys its own settings, payments and procurements; a delete wipes its own ([283ba6c](https://github.com/CodeStreamly/Vikha/commit/283ba6cddd2a177a421867b045667bdeb2a649ec)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#244:** every row of a workspace's money, settings and AI clients names its workspace ([a12bcdd](https://github.com/CodeStreamly/Vikha/commit/a12bcdd56f9ca90ec9b16136f09cbaebf0f3096f)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#244:** every store reads and writes only inside its workspace ([94c666a](https://github.com/CodeStreamly/Vikha/commit/94c666a8922dda1bb4898742c186fdad9ee7663e)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#244:** every workspace table requires its workspace; keys and links are per workspace ([cb9217b](https://github.com/CodeStreamly/Vikha/commit/cb9217b5563c80ed31a7235b4357dd30c732a441)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#245:** a browser keeps a sign-in per workspace, switches between them and adds its own ([27628b8](https://github.com/CodeStreamly/Vikha/commit/27628b833980bcf578972ffc7bbb07e22acb73e4)), closes [#245](https://github.com/CodeStreamly/Vikha/issues/245)
* **#245:** each request is served from its workspace, the one its cookie names if its person is in ([4108577](https://github.com/CodeStreamly/Vikha/commit/4108577c2c1a64262b19d280eb8bdd60ddbb9b30)), closes [#245](https://github.com/CodeStreamly/Vikha/issues/245)
* **#245:** the workspace switcher on the page lists, opens and adds workspaces ([a48466f](https://github.com/CodeStreamly/Vikha/commit/a48466fb9032a4d81ab58f776331572d68784a04)), closes [#245](https://github.com/CodeStreamly/Vikha/issues/245) [#309](https://github.com/CodeStreamly/Vikha/issues/309) [#359](https://github.com/CodeStreamly/Vikha/issues/359) [#360](https://github.com/CodeStreamly/Vikha/issues/360) [#361](https://github.com/CodeStreamly/Vikha/issues/361)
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
* **#297:** the page counts a payment's expected day by the shared domain's rule ([b8a3aaa](https://github.com/CodeStreamly/Vikha/commit/b8a3aaa12806bc8f47f76bb9285c93a053df1bd4)), closes [#297](https://github.com/CodeStreamly/Vikha/issues/297)
* **#303:** a defect is filed at once, a security hole privately, after a search for what is near it ([f9b1f98](https://github.com/CodeStreamly/Vikha/commit/f9b1f98f92b1e6db5fe4adf2d0731217595164d3)), closes [#303](https://github.com/CodeStreamly/Vikha/issues/303)
* **#303:** a security hole is told only in a private advisory until its fix is released ([8866efb](https://github.com/CodeStreamly/Vikha/commit/8866efbed69b2320e7f06c0d648c38d7c7d1889c)), closes [#303](https://github.com/CodeStreamly/Vikha/issues/303)
* **#303:** the gate refuses a known-issue mark without its open issue, and every security mark ([dd4d588](https://github.com/CodeStreamly/Vikha/commit/dd4d588aa64f5faab4ed547f80f33fc6d85dc7f2)), closes [#303](https://github.com/CodeStreamly/Vikha/issues/303)
* **#324:** the owner chooses where problems go: Vikha's GitHub, a form, an e-mail or nowhere ([3ab6357](https://github.com/CodeStreamly/Vikha/commit/3ab635709ea865d62b9ac076339694305090a4d6)), closes [#324](https://github.com/CodeStreamly/Vikha/issues/324)
* **#324:** the page hands help and feedback its addresses and the failed read's code ([f70430c](https://github.com/CodeStreamly/Vikha/commit/f70430ce538353a6daeb9ad0f37a46e4fcc56985)), closes [#324](https://github.com/CodeStreamly/Vikha/issues/324)
* **#332:** the sign-in page's language switch at the top, a calm foot ([5fb5abd](https://github.com/CodeStreamly/Vikha/commit/5fb5abd1666b751e58af725863c484b6bf15cd24)), closes [#332](https://github.com/CodeStreamly/Vikha/issues/332)
* **#335:** a design version is taken from its release, checked against its SHA256SUMS ([9f7694d](https://github.com/CodeStreamly/Vikha/commit/9f7694dc87d2026006ab896881560b609a54bebb)), closes [#335](https://github.com/CodeStreamly/Vikha/issues/335)
* **#345:** the owner's words and the repository's state survive a compaction ([e4dd6e5](https://github.com/CodeStreamly/Vikha/commit/e4dd6e526c744935bd8509efef47962edd8bbdb7)), closes [#345](https://github.com/CodeStreamly/Vikha/issues/345)
* **#348:** a change of documents only passes the gate on the stages that read text ([9109799](https://github.com/CodeStreamly/Vikha/commit/910979904cb7d56b0248c711b60620f25bf13bfa)), closes [#348](https://github.com/CodeStreamly/Vikha/issues/348)
* **#351:** the rules are a graph of small files, held by the stage rules and drawn as a picture ([92e9190](https://github.com/CodeStreamly/Vikha/commit/92e9190b872dbab2dceea8328e6fa3ee1cc1345d)), closes [#351](https://github.com/CodeStreamly/Vikha/issues/351)
* **#352:** every session reads only the rules it always needs, within a budget the stage holds ([30cc4a0](https://github.com/CodeStreamly/Vikha/commit/30cc4a00df039fe67384d1ba61f1d0920ec81b74)), closes [#352](https://github.com/CodeStreamly/Vikha/issues/352)


### Bug Fixes

* **#244:** deleting the copy's workspace also deletes the rows that name no workspace ([e494203](https://github.com/CodeStreamly/Vikha/commit/e494203f76a761ca9c16ccefc160ecc838b6247d)), closes [#244](https://github.com/CodeStreamly/Vikha/issues/244)
* **#247:** the settings window sends the team only to one who may see the people ([b51993f](https://github.com/CodeStreamly/Vikha/commit/b51993f3fbabd414bb406bdb7717be779a4f1a66)), closes [#247](https://github.com/CodeStreamly/Vikha/issues/247)
* **#248:** the rollback reaches psql only as sql, and its imported check asks before an edit ([970adb0](https://github.com/CodeStreamly/Vikha/commit/970adb0921f8458dc2242bf34e5afa05bd38a9cd)), closes [#248](https://github.com/CodeStreamly/Vikha/issues/248)
* **#274:** the tracker match is read only by the copy's owner, and by an agent only with the chart ([aab9d9f](https://github.com/CodeStreamly/Vikha/commit/aab9d9ff33282f7529d4db0bebd79853e907db62)), closes [#274](https://github.com/CodeStreamly/Vikha/issues/274)
* **#299:** a fee names only the client payments its person may see ([c770917](https://github.com/CodeStreamly/Vikha/commit/c77091791f33bdc1a527788e9451b7dd1ea2a3ac)), closes [#299](https://github.com/CodeStreamly/Vikha/issues/299)
* **#299:** a procurement is recorded only in a project its person may see ([d190c78](https://github.com/CodeStreamly/Vikha/commit/d190c78c8a4963a13a28c3fca060d0d5b0190455)), closes [#299](https://github.com/CodeStreamly/Vikha/issues/299)
* **#310:** a local copy's first visit is the design's sign-in page, entered by name ([392c54e](https://github.com/CodeStreamly/Vikha/commit/392c54ecfc00ed2f6b8d094fcf6dd49cbd635322)), closes [#310](https://github.com/CodeStreamly/Vikha/issues/310)
* **#313:** a comment in SQL, a remote engine or a line run on another machine counts as production ([071b776](https://github.com/CodeStreamly/Vikha/commit/071b776bb74259032a9abc4a8a0febae50445432)), closes [#313](https://github.com/CodeStreamly/Vikha/issues/313)
* **#313:** a line handed to another machine after timeout or xargs is checked too ([d6b1a73](https://github.com/CodeStreamly/Vikha/commit/d6b1a73f3aeb8644e7f26ce4b3e4b7780193ac6f)), closes [#313](https://github.com/CodeStreamly/Vikha/issues/313)
* **#313:** an unknown function's call, or a client on another machine, counts as a production change ([066e185](https://github.com/CodeStreamly/Vikha/commit/066e185fe6c443a3779d3e885ef0abbd9a4a2e11)), closes [#313](https://github.com/CodeStreamly/Vikha/issues/313)
* **#314:** a backquote after a backslash is text to the command reader, as it is to bash ([41c6105](https://github.com/CodeStreamly/Vikha/commit/41c6105ec845581a99780199d26f263d8911fb0b)), closes [#314](https://github.com/CodeStreamly/Vikha/issues/314)
* **#316:** only the owner moves time off's calendar; the tracker is called only on public https ([0ff835d](https://github.com/CodeStreamly/Vikha/commit/0ff835d58600944ff3b37a351ffc6e9970488b2b)), closes [#318](https://github.com/CodeStreamly/Vikha/issues/318) [#316](https://github.com/CodeStreamly/Vikha/issues/316) [#317](https://github.com/CodeStreamly/Vikha/issues/317)
* **#319:** the tracker's address check calls ipv6 only in global unicast, outside its special blocks ([b1b3ef9](https://github.com/CodeStreamly/Vikha/commit/b1b3ef997834f9d67b094ff41307d326fcc5485a)), closes [#319](https://github.com/CodeStreamly/Vikha/issues/319)
* **#320:** a change is recorded by the person the server knows the caller as ([d1c56c3](https://github.com/CodeStreamly/Vikha/commit/d1c56c3c85abbe5e29924420d585f217061cbd12)), closes [#320](https://github.com/CodeStreamly/Vikha/issues/320)
* **#321:** the tracker is connected to only at the public addresses its own lookup checked ([739bc08](https://github.com/CodeStreamly/Vikha/commit/739bc083595eab0dad4098ea4908fe6893ff0c3e)), closes [#321](https://github.com/CodeStreamly/Vikha/issues/321)
* **#325:** the development server names the rebuild when its image lacks a package the code imports ([be5c413](https://github.com/CodeStreamly/Vikha/commit/be5c4139e3dc4b582e2b26faed74a438db2a9baa)), closes [#325](https://github.com/CodeStreamly/Vikha/issues/325)
* **#326:** on a copy with sign-in, a client grant that names nobody is refused until allowed again ([74818ef](https://github.com/CodeStreamly/Vikha/commit/74818ef0fce707a2a82ea9bd12610af8a88f18e4)), closes [#326](https://github.com/CodeStreamly/Vikha/issues/326)
* **#328:** earned value counts every hour logged, however long ago ([9913063](https://github.com/CodeStreamly/Vikha/commit/99130632c7f744c633b23ad070eb23d5b14739a9)), closes [#328](https://github.com/CodeStreamly/Vikha/issues/328)
* **#329:** the folded menu draws the workspace mark on the icons' column, from the design ([25b33f4](https://github.com/CodeStreamly/Vikha/commit/25b33f4e7f147264d8acdd2505e194d1ddd05bf3)), closes [#329](https://github.com/CodeStreamly/Vikha/issues/329)
* **#331:** the gate counts every pytest run of a stage ([49e757e](https://github.com/CodeStreamly/Vikha/commit/49e757e8fd434070cebb081687ca86b42d369f88)), closes [#331](https://github.com/CodeStreamly/Vikha/issues/331)
* **#333:** the mutation stages copy no coverage folder a test stage beside them rewrites ([c8c067a](https://github.com/CodeStreamly/Vikha/commit/c8c067a7ef7d9f2325c73c12c8e3b9759223e6ca)), closes [#333](https://github.com/CodeStreamly/Vikha/issues/333)
* **#334:** the calendar consent takes a free port itself when asked for port 0 ([130b08b](https://github.com/CodeStreamly/Vikha/commit/130b08ba24963f6cf90cfcd965035b16999e0b1c)), closes [#334](https://github.com/CodeStreamly/Vikha/issues/334)
* **#341:** pushing a design stage again updates its open pull request's description ([fad9352](https://github.com/CodeStreamly/Vikha/commit/fad93523f9be9089e899314da990f9257b81b3cc)), closes [#341](https://github.com/CodeStreamly/Vikha/issues/341)
* **#342:** a design stage merges when each check's latest run passed ([6912962](https://github.com/CodeStreamly/Vikha/commit/6912962c5125438c786c2af3a5693c7306085351)), closes [#342](https://github.com/CodeStreamly/Vikha/issues/342)
* **#348:** a documents' run is checked again on the tree it records ([1ef2bcc](https://github.com/CodeStreamly/Vikha/commit/1ef2bcca847013a96f27dfc2b3dd3618ee6346de)), closes [#348](https://github.com/CodeStreamly/Vikha/issues/348)
* **#353:** a workspace reads a calendar through the copy's consent only when it is the copy's first ([8add537](https://github.com/CodeStreamly/Vikha/commit/8add537815004bd20b3600d8dae777430848db54)), closes [#353](https://github.com/CodeStreamly/Vikha/issues/353)
* **#357:** the copy's first workspace is never one a person made, also after the first was deleted ([76671e6](https://github.com/CodeStreamly/Vikha/commit/76671e6cfe7f9d856c863bfbc51025f8c5264e98)), closes [#357](https://github.com/CodeStreamly/Vikha/issues/357)
* **guard:** a nested backquote and a runner in the program's place are read as bash reads them ([9b32f81](https://github.com/CodeStreamly/Vikha/commit/9b32f8114c1090a31a2f2b6c7267348485230ace)), closes [#313](https://github.com/CodeStreamly/Vikha/issues/313) [#314](https://github.com/CodeStreamly/Vikha/issues/314)


### Performance Improvements

* **#336:** importing payments writes one statement per table, however many payments ([d330c60](https://github.com/CodeStreamly/Vikha/commit/d330c6074e84335a390609fbc4c5540a13a9fc1c)), closes [#349](https://github.com/CodeStreamly/Vikha/issues/349) [#336](https://github.com/CodeStreamly/Vikha/issues/336)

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
