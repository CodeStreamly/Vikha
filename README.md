# Vikha

**A planning chart for a project manager and the team: milestones, the work under them, each person's load, the
problems and the money, in one view, over your task tracker or Vikha's own tasks, with an MCP server for AI agents.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.2.0)](CHANGELOG.md) <!-- x-release-please-version -->
![Status: early, not yet public](https://img.shields.io/badge/status-early%2C%20not%20yet%20public-orange.svg)

## Why Vikha

A project manager keeps the plan in one tool, the team's tasks in another, who is away in a calendar and the money
in a spreadsheet, and joins them by hand every week. Vikha joins them for you:

- **One chart for the whole portfolio.** Milestones and the work under them on a timeline, in the order the tasks
  block each other, with what is late or stuck marked where it happens.
- **People and their load.** Who works on what, how much of each person's week is taken, who is away.
- **Money beside the plan.** Payments and costs per project, money received with the rate of its day, who recorded
  it and why.
- **Over the tracker you already use, or none.** Jira first (read only by default; both ways only when a workspace
  allows it), more trackers later. A small team can keep its tasks in Vikha itself, or leave a tracker step by step.
- **Private where it must be.** Access is set per person, per area and per project; the server sends only what a
  person may see. Personal task spaces stay invisible to everyone else, the workspace owner included.
- **Built for agents too.** An MCP server over the same use cases as the page, with the same rights and history, so
  Claude, ChatGPT or Claude Code can read and update the plan on a person's behalf.
- **Yours to host.** Open source (AGPL-3.0): run it with Docker on your own machine or server, or use the hosted
  Vikha once it exists.

## Quick start

Vikha runs today as a local server and its page, on PostgreSQL from a local [Supabase](https://supabase.com) stack.
You need Docker (or OrbStack), the [Supabase CLI](https://supabase.com/docs/guides/cli), Node 22+ with pnpm, and
[uv](https://docs.astral.sh/uv/).

```sh
git clone https://github.com/CodeStreamly/Vikha.git && cd Vikha
bash scripts/setup.sh                 # once: dependencies and the git hooks
cp apps/gantt/.env.example apps/gantt/.env   # once: development's settings, on the invented workspace
bash scripts/seed.sh                  # the database, its role, the server and the page; the invented data in
open https://vikha.local
```

Development runs only on invented data (Acme, Lumen Works, Nadia, Omar: `apps/gantt/seed/`). A team that uses Vikha
runs its own copy from a released image, with its own database, secrets and dumps, in a folder of its own:
[`deploy/README.md`](deploy/README.md). `apps/gantt/README.md` explains every setting, where the data lives and how
backups work. A first-run wizard that replaces `.env` with settings in the app is on the roadmap (VK-2).

## The stack, in short

TypeScript everywhere: a React page drawn only with the Vikha design system, a Hono server on Node, shared domain
types, PostgreSQL through Supabase (Auth, row-level security, Realtime, Queues), and an MCP server (protocol
2026-07-28) inside the same server. It runs on Vercel with Supabase or, self-hosted, in Docker. The decisions and
their reasons: [`Docs/Stack.md`](Docs/Stack.md). The server, the page and their shared domain are TypeScript
since VK-16; the cloud, sign-in and MCP are next.

Versions follow SemVer, one version for the server and the page, `0.x` until the code is public; releases and
[`CHANGELOG.md`](CHANGELOG.md) are made by release-please from Conventional Commit messages
([`Docs/Stack.md`](Docs/Stack.md) → Versions).

## Roadmap

Drawn from the issues on the project board, through their copy in `Docs/Tasks/` (`.claude/rules/workflow.md` → Tasks), by `scripts/checks/roadmap.py`, and checked on
every quality run, so it is always the tasks' own state. The plan in words: [`Docs/Direction.md`](Docs/Direction.md).

<!-- roadmap:start -->

```mermaid
flowchart LR
  classDef done fill:#1a7f37,stroke:#116329,color:#ffffff
  classDef doing fill:#9a6700,stroke:#7d4e00,color:#ffffff
  classDef next fill:#0969da,stroke:#0550ae,color:#ffffff
  classDef later fill:#6e7781,stroke:#57606a,color:#ffffff
  subgraph M1["1. Foundation"]
    T4["#4 Take the latest design system"]:::done
    T17["#17 Local Supabase"]:::done
    T18["#18 The TypeScript stack"]:::done
    T19["#19 The version in Settings"]:::next
    T20["#20 Strict types, no swallowed errors, guard rails"]:::done
    T38["#38 Close the guard bypasses and prove the built image runs"]:::done
    T39["#39 Every hard rule has its guard"]:::done
    T40["#40 Each agent in its own worktree"]:::done
    T41["#41 Wipe Docker, restore the database in one command"]:::done
    T42["#42 Develop here, run a workspace's own copy elsewhere"]:::next
    T43["#43 The shell guard reads every command that can write a file"]:::done
    T44["#44 Claude reviews a pull request only when the owner asks"]:::done
    T45["#45 A crashed guard never locks the agent out of repairing it"]:::done
    T46["#46 A hint left unfixed comes back before the stop"]:::done
    T47["#47 A docs read before a compaction no longer counts"]:::done
    T48["#48 The item in progress says what the agent does now"]:::done
    T49["#49 Every stage of the gate says what it checked"]:::done
    T50["#50 Two gate runs in one copy never see each other's files"]:::done
    T51["#51 Install from a release link, update from Settings"]:::later
    T52["#52 Tasks live in GitHub Issues and Project"]:::done
    T53["#53 The shell guard lets a read of git config through"]:::done
    T54["#54 A new install opens on a demo workspace"]:::next
    T55["#55 A production database is read-only for agents"]:::done
    T56["#56 The team works in its own copy, development runs on invented data"]:::done
    T57["#57 A message from another agent is not the owner's ask"]:::done
    T58["#58 The question check knows which steps only the owner can take"]:::done
    T61["#61 The CLA and the open-core licences, done the way the sources do it"]:::next
    T63["#63 A daily backup survives a sleeping laptop and a re-created network"]:::next
    T64["#64 A fresh install shows its plan without a manual refresh"]:::next
    T65["#65 Hook false refusals queued behind the guard review"]:::done
    T66["#66 The naming convention is checked by the linter, not only written"]:::doing
    T67["#67 A new dependency is refused until its research is recorded"]:::next
  end
  subgraph M2["2. Money and load"]
    T21["#21 Acceptance and the payment schedule"]:::next
    T22["#22 Budgets by milestone"]:::later
    T23["#23 People's rates and pay"]:::later
    T24["#24 Commissions and other costs"]:::later
    T25["#25 Billable hours and who works on what"]:::next
    T26["#26 The real money in"]:::later
    T27["#27 Money for management on the web"]:::later
  end
  subgraph M3["3. Workspace and access"]
    T5["#5 Workspace settings in the database"]:::next
    T11["#11 Sign-in and flexible access"]:::later
  end
  subgraph M4["4. Tasks"]
    T6["#6 Own tasks stored in Vikha, with the PM's list imported"]:::next
    T7["#7 The task board page"]:::later
    T9["#9 Task spaces"]:::later
    T13["#13 Recurring tasks"]:::later
    T14["#14 Jira status moves both ways, when allowed"]:::later
    T28["#28 Tasks kept in Vikha"]:::next
    T29["#29 Time at the moment"]:::later
    T30["#30 Leaving Jira project by project"]:::later
  end
  subgraph M5["5. Project management"]
    T31["#31 Charters, change requests and baselines"]:::later
    T32["#32 Scope, requirements and quality"]:::later
    T33["#33 Risks and issues"]:::later
    T34["#34 Status reports, stakeholders and communications"]:::later
    T35["#35 Resources and sourcing"]:::later
    T36["#36 The client cabinet"]:::later
  end
  subgraph M6["6. Agent"]
    T8["#8 MCP server over the use cases"]:::later
    T15["#15 Time tracking from the agent's work"]:::next
    T37["#37 Delivery by agents"]:::later
  end
  subgraph M7["7. Team and knowledge"]
    T10["#10 Meetings with transcripts"]:::later
    T12["#12 Team with closed fields"]:::later
    T16["#16 Project knowledge"]:::later
  end
  subgraph M8["Not placed in a milestone yet"]
    T69["#69 Take the design system from its own repository"]:::done
    T86["#86 Take design system 1797369528-b5f0"]:::next
    T87["#87 Change kinds and the contract"]:::next
    T88["#88 Change request chains and new work"]:::next
    T89["#89 The agent under control"]:::next
    T90["#90 Fireflies meetings copied into Vikha"]:::next
    T91["#91 What if a task slips; the milestones lane"]:::next
    T92["#92 Code behind a task"]:::next
    T93["#93 The agent pack"]:::next
    T94["#94 The agent proposes"]:::next
    T95["#95 Automations"]:::next
    T96["#96 Small additions"]:::next
    T97["#97 Slack"]:::next
    T98["#98 Earned value and the charts page"]:::next
    T99["#99 One address per install"]:::next
    T100["#100 Change requests - baseline, was and now, client approval"]:::next
    T102["#102 The green record is written by a step the checked code cannot reach"]:::next
    T105["#105 The core names no outside service - Jira, Fireflies, the AI model and the rest stay in their adapters"]:::next
  end
  T4 --> T5
  T4 --> T6
  T6 --> T7
  T6 --> T8
  T11 --> T8
  T7 --> T9
  T9 --> T10
  T5 --> T11
  T18 --> T11
  T11 --> T12
  T6 --> T13
  T5 --> T14
  T7 --> T14
  T8 --> T16
  T17 --> T18
  T20 --> T18
  T4 --> T19
  T4 --> T21
  T18 --> T21
  T21 --> T22
  T21 --> T23
  T21 --> T24
  T18 --> T25
  T22 --> T26
  T23 --> T26
  T24 --> T26
  T25 --> T26
  T11 --> T27
  T26 --> T27
  T18 --> T28
  T28 --> T29
  T5 --> T30
  T28 --> T30
  T21 --> T31
  T21 --> T32
  T21 --> T33
  T21 --> T34
  T21 --> T35
  T11 --> T36
  T21 --> T36
  T31 --> T36
  T34 --> T36
  T28 --> T37
  T41 --> T42
  T42 --> T51
```

Green: done. Amber: in progress. Blue: next, everything it needs is done. Grey: later. An arrow points from a task to one that needs it. Each task is the issue of that number.

### 1. Foundation

| Task                                                                   | Status |
| ---------------------------------------------------------------------- | ------ |
| #4 Take the latest design system                                       | done   |
| #17 Local Supabase                                                     | done   |
| #18 The TypeScript stack                                               | done   |
| #19 The version in Settings                                            | next   |
| #20 Strict types, no swallowed errors, guard rails                     | done   |
| #38 Close the guard bypasses and prove the built image runs            | done   |
| #39 Every hard rule has its guard                                      | done   |
| #40 Each agent in its own worktree                                     | done   |
| #41 Wipe Docker, restore the database in one command                   | done   |
| #42 Develop here, run a workspace's own copy elsewhere                 | next   |
| #43 The shell guard reads every command that can write a file          | done   |
| #44 Claude reviews a pull request only when the owner asks             | done   |
| #45 A crashed guard never locks the agent out of repairing it          | done   |
| #46 A hint left unfixed comes back before the stop                     | done   |
| #47 A docs read before a compaction no longer counts                   | done   |
| #48 The item in progress says what the agent does now                  | done   |
| #49 Every stage of the gate says what it checked                       | done   |
| #50 Two gate runs in one copy never see each other's files             | done   |
| #51 Install from a release link, update from Settings                  | later  |
| #52 Tasks live in GitHub Issues and Project                            | done   |
| #53 The shell guard lets a read of git config through                  | done   |
| #54 A new install opens on a demo workspace                            | next   |
| #55 A production database is read-only for agents                      | done   |
| #56 The team works in its own copy, development runs on invented data  | done   |
| #57 A message from another agent is not the owner's ask                | done   |
| #58 The question check knows which steps only the owner can take       | done   |
| #61 The CLA and the open-core licences, done the way the sources do it | next   |
| #63 A daily backup survives a sleeping laptop and a re-created network | next   |
| #64 A fresh install shows its plan without a manual refresh            | next   |
| #65 Hook false refusals queued behind the guard review                 | done   |
| #66 The naming convention is checked by the linter, not only written   | doing  |
| #67 A new dependency is refused until its research is recorded         | next   |

### 2. Money and load

| Task                                     | Status |
| ---------------------------------------- | ------ |
| #21 Acceptance and the payment schedule  | next   |
| #22 Budgets by milestone                 | later  |
| #23 People's rates and pay               | later  |
| #24 Commissions and other costs          | later  |
| #25 Billable hours and who works on what | next   |
| #26 The real money in                    | later  |
| #27 Money for management on the web      | later  |

### 3. Workspace and access

| Task                                  | Status |
| ------------------------------------- | ------ |
| #5 Workspace settings in the database | next   |
| #11 Sign-in and flexible access       | later  |

### 4. Tasks

| Task                                                      | Status |
| --------------------------------------------------------- | ------ |
| #6 Own tasks stored in Vikha, with the PM's list imported | next   |
| #7 The task board page                                    | later  |
| #9 Task spaces                                            | later  |
| #13 Recurring tasks                                       | later  |
| #14 Jira status moves both ways, when allowed             | later  |
| #28 Tasks kept in Vikha                                   | next   |
| #29 Time at the moment                                    | later  |
| #30 Leaving Jira project by project                       | later  |

### 5. Project management

| Task                                                | Status |
| --------------------------------------------------- | ------ |
| #31 Charters, change requests and baselines         | later  |
| #32 Scope, requirements and quality                 | later  |
| #33 Risks and issues                                | later  |
| #34 Status reports, stakeholders and communications | later  |
| #35 Resources and sourcing                          | later  |
| #36 The client cabinet                              | later  |

### 6. Agent

| Task                                    | Status |
| --------------------------------------- | ------ |
| #8 MCP server over the use cases        | later  |
| #15 Time tracking from the agent's work | next   |
| #37 Delivery by agents                  | later  |

### 7. Team and knowledge

| Task                          | Status |
| ----------------------------- | ------ |
| #10 Meetings with transcripts | later  |
| #12 Team with closed fields   | later  |
| #16 Project knowledge         | later  |

### Not placed in a milestone yet

| Task                                                                                                       | Status |
| ---------------------------------------------------------------------------------------------------------- | ------ |
| #69 Take the design system from its own repository                                                         | done   |
| #86 Take design system 1797369528-b5f0                                                                     | next   |
| #87 Change kinds and the contract                                                                          | next   |
| #88 Change request chains and new work                                                                     | next   |
| #89 The agent under control                                                                                | next   |
| #90 Fireflies meetings copied into Vikha                                                                   | next   |
| #91 What if a task slips; the milestones lane                                                              | next   |
| #92 Code behind a task                                                                                     | next   |
| #93 The agent pack                                                                                         | next   |
| #94 The agent proposes                                                                                     | next   |
| #95 Automations                                                                                            | next   |
| #96 Small additions                                                                                        | next   |
| #97 Slack                                                                                                  | next   |
| #98 Earned value and the charts page                                                                       | next   |
| #99 One address per install                                                                                | next   |
| #100 Change requests - baseline, was and now, client approval                                              | next   |
| #102 The green record is written by a step the checked code cannot reach                                   | next   |
| #105 The core names no outside service - Jira, Fireflies, the AI model and the rest stay in their adapters | next   |

<!-- roadmap:end -->

## Plugins

[`plugins/vikha-time`](plugins/vikha-time): a Claude Code plugin that records the time a person works with an agent,
per task (VK-12). It has its own version and changelog.

## Contributing

Contributions are welcome once the repository is public. Read [`CONTRIBUTING.md`](CONTRIBUTING.md): how work is
picked from the tasks, the quality gate (`bash scripts/quality.sh`, every gate in
[`Docs/Quality.md`](Docs/Quality.md)), the commit format and the contributor licence agreement. Coding agents start
with [`AGENTS.md`](AGENTS.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report vulnerabilities
privately as [`SECURITY.md`](SECURITY.md) says.

## License

[GNU Affero General Public License v3.0](LICENSE). Anyone may run, study and change Vikha; whoever offers a changed
Vikha as a service to others must publish their changes under the same licence. Copyright CodeStreamly. "Vikha" is
a name of CodeStreamly; the licence covers the code, not the name.
