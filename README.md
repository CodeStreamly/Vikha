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
open http://127.0.0.1:63200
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

Drawn from the task files in [`Docs/Tasks/`](Docs/Tasks/README.md) by `scripts/checks/roadmap.py`, and checked on
every quality run, so it is always the tasks' own state. The plan in words: [`Docs/Direction.md`](Docs/Direction.md).

<!-- roadmap:start -->

```mermaid
flowchart LR
  classDef done fill:#1a7f37,stroke:#116329,color:#ffffff
  classDef next fill:#0969da,stroke:#0550ae,color:#ffffff
  classDef later fill:#6e7781,stroke:#57606a,color:#ffffff
  subgraph M1["1. Foundation"]
    VK1["VK-1 Take the latest design system"]:::done
    VK15["VK-15 Local Supabase"]:::done
    VK16["VK-16 The TypeScript stack"]:::done
    VK17["VK-17 The version in Settings"]:::next
    VK18["VK-18 Strict types, no swallowed errors, guard rails"]:::done
    VK36["VK-36 Close the guard bypasses and prove the built image runs"]:::done
    VK37["VK-37 Every hard rule has its guard"]:::done
    VK38["VK-38 Each agent in its own worktree"]:::done
    VK39["VK-39 Wipe Docker, restore the database in one command"]:::done
    VK40["VK-40 Develop here, run a workspace's own copy elsewhere"]:::next
    VK41["VK-41 The shell guard reads every command that can write a file"]:::done
    VK42["VK-42 Claude reviews a pull request only when the owner asks"]:::done
    VK43["VK-43 A crashed guard never locks the agent out of repairing it"]:::done
    VK44["VK-44 A hint left unfixed comes back before the stop"]:::done
    VK45["VK-45 A docs read before a compaction no longer counts"]:::done
    VK46["VK-46 The item in progress says what the agent does now"]:::done
    VK47["VK-47 Every stage of the gate says what it checked"]:::done
    VK48["VK-48 Two gate runs in one copy never see each other's files"]:::done
    VK49["VK-49 Install from a release link, update from Settings"]:::later
    VK50["VK-50 Tasks live in GitHub Issues and Project"]:::next
    VK51["VK-51 The shell guard lets a read of git config through"]:::done
    VK52["VK-52 A new install opens on a demo workspace"]:::next
    VK53["VK-53 A production database is read-only for agents"]:::next
    VK54["VK-54 The team works in its own copy, development runs on invented data"]:::done
    VK55["VK-55 A message from another agent is not the owner's ask"]:::done
    VK56["VK-56 The question check knows which steps only the owner can take"]:::done
    VK57["VK-57 The git guard reads a repository variable set by any builtin"]:::next
    VK58["VK-58 The shell guard reads a quote joined across quoting styles"]:::next
    VK59["VK-59 The CLA and the open-core licences, done the way the sources do it"]:::next
    VK60["VK-60 A weakening is approved by the owner's yes, not by his hand"]:::next
    VK61["VK-61 A daily backup survives a sleeping laptop and a re-created network"]:::next
    VK62["VK-62 A fresh install shows its plan without a manual refresh"]:::next
    VK63["VK-63 Hook false refusals queued behind the guard review"]:::done
    VK64["VK-64 The naming convention is checked by the linter, not only written"]:::next
    VK65["VK-65 A new dependency is refused until its research is recorded"]:::next
    VK66["VK-66 The shared hooks plugin is an outside plugin"]:::next
    VK67["VK-67 Take the design system from its own repository"]:::next
  end
  subgraph M2["2. Money and load"]
    VK19["VK-19 Acceptance and the payment schedule"]:::next
    VK20["VK-20 Budgets by milestone"]:::later
    VK21["VK-21 People's rates and pay"]:::later
    VK22["VK-22 Commissions and other costs"]:::later
    VK23["VK-23 Billable hours and who works on what"]:::next
    VK24["VK-24 The real money in"]:::later
    VK25["VK-25 Money for management on the web"]:::later
  end
  subgraph M3["3. Workspace and access"]
    VK2["VK-2 Workspace settings in the database"]:::next
    VK8["VK-8 Sign-in and flexible access"]:::later
  end
  subgraph M4["4. Tasks"]
    VK3["VK-3 Own tasks stored in Vikha, with the PM's list imported"]:::next
    VK4["VK-4 The task board page"]:::later
    VK6["VK-6 Task spaces"]:::later
    VK10["VK-10 Recurring tasks"]:::later
    VK11["VK-11 Jira status moves both ways, when allowed"]:::later
    VK26["VK-26 Tasks kept in Vikha"]:::next
    VK27["VK-27 Time at the moment"]:::later
    VK28["VK-28 Leaving Jira project by project"]:::later
  end
  subgraph M5["5. Project management"]
    VK29["VK-29 Charters, change requests and baselines"]:::later
    VK30["VK-30 Scope, requirements and quality"]:::later
    VK31["VK-31 Risks and issues"]:::later
    VK32["VK-32 Status reports, stakeholders and communications"]:::later
    VK33["VK-33 Resources and sourcing"]:::later
    VK34["VK-34 The client cabinet"]:::later
  end
  subgraph M6["6. Agent"]
    VK5["VK-5 MCP server over the use cases"]:::later
    VK12["VK-12 Time tracking from the agent's work"]:::next
    VK35["VK-35 Delivery by agents"]:::later
  end
  subgraph M7["7. Team and knowledge"]
    VK7["VK-7 Meetings with transcripts"]:::later
    VK9["VK-9 Team with closed fields"]:::later
    VK13["VK-13 Project knowledge"]:::later
  end
  VK1 --> VK2
  VK1 --> VK3
  VK3 --> VK4
  VK3 --> VK5
  VK8 --> VK5
  VK4 --> VK6
  VK6 --> VK7
  VK2 --> VK8
  VK16 --> VK8
  VK8 --> VK9
  VK3 --> VK10
  VK4 --> VK11
  VK2 --> VK11
  VK5 --> VK13
  VK15 --> VK16
  VK18 --> VK16
  VK1 --> VK17
  VK1 --> VK19
  VK16 --> VK19
  VK19 --> VK20
  VK19 --> VK21
  VK19 --> VK22
  VK16 --> VK23
  VK20 --> VK24
  VK21 --> VK24
  VK22 --> VK24
  VK23 --> VK24
  VK24 --> VK25
  VK8 --> VK25
  VK16 --> VK26
  VK26 --> VK27
  VK26 --> VK28
  VK2 --> VK28
  VK19 --> VK29
  VK19 --> VK30
  VK19 --> VK31
  VK19 --> VK32
  VK19 --> VK33
  VK8 --> VK34
  VK19 --> VK34
  VK29 --> VK34
  VK32 --> VK34
  VK26 --> VK35
  VK39 --> VK40
  VK40 --> VK49
```

Green: done. Blue: next, everything it needs is done. Grey: later. An arrow points from a task to one that needs it.

### 1. Foundation

| Task                                                                     | Status |
| ------------------------------------------------------------------------ | ------ |
| VK-1 Take the latest design system                                       | done   |
| VK-15 Local Supabase                                                     | done   |
| VK-16 The TypeScript stack                                               | done   |
| VK-17 The version in Settings                                            | next   |
| VK-18 Strict types, no swallowed errors, guard rails                     | done   |
| VK-36 Close the guard bypasses and prove the built image runs            | done   |
| VK-37 Every hard rule has its guard                                      | done   |
| VK-38 Each agent in its own worktree                                     | done   |
| VK-39 Wipe Docker, restore the database in one command                   | done   |
| VK-40 Develop here, run a workspace's own copy elsewhere                 | next   |
| VK-41 The shell guard reads every command that can write a file          | done   |
| VK-42 Claude reviews a pull request only when the owner asks             | done   |
| VK-43 A crashed guard never locks the agent out of repairing it          | done   |
| VK-44 A hint left unfixed comes back before the stop                     | done   |
| VK-45 A docs read before a compaction no longer counts                   | done   |
| VK-46 The item in progress says what the agent does now                  | done   |
| VK-47 Every stage of the gate says what it checked                       | done   |
| VK-48 Two gate runs in one copy never see each other's files             | done   |
| VK-49 Install from a release link, update from Settings                  | later  |
| VK-50 Tasks live in GitHub Issues and Project                            | next   |
| VK-51 The shell guard lets a read of git config through                  | done   |
| VK-52 A new install opens on a demo workspace                            | next   |
| VK-53 A production database is read-only for agents                      | next   |
| VK-54 The team works in its own copy, development runs on invented data  | done   |
| VK-55 A message from another agent is not the owner's ask                | done   |
| VK-56 The question check knows which steps only the owner can take       | done   |
| VK-57 The git guard reads a repository variable set by any builtin       | next   |
| VK-58 The shell guard reads a quote joined across quoting styles         | next   |
| VK-59 The CLA and the open-core licences, done the way the sources do it | next   |
| VK-60 A weakening is approved by the owner's yes, not by his hand        | next   |
| VK-61 A daily backup survives a sleeping laptop and a re-created network | next   |
| VK-62 A fresh install shows its plan without a manual refresh            | next   |
| VK-63 Hook false refusals queued behind the guard review                 | done   |
| VK-64 The naming convention is checked by the linter, not only written   | next   |
| VK-65 A new dependency is refused until its research is recorded         | next   |
| VK-66 The shared hooks plugin is an outside plugin                       | next   |
| VK-67 Take the design system from its own repository                     | next   |

### 2. Money and load

| Task                                       | Status |
| ------------------------------------------ | ------ |
| VK-19 Acceptance and the payment schedule  | next   |
| VK-20 Budgets by milestone                 | later  |
| VK-21 People's rates and pay               | later  |
| VK-22 Commissions and other costs          | later  |
| VK-23 Billable hours and who works on what | next   |
| VK-24 The real money in                    | later  |
| VK-25 Money for management on the web      | later  |

### 3. Workspace and access

| Task                                    | Status |
| --------------------------------------- | ------ |
| VK-2 Workspace settings in the database | next   |
| VK-8 Sign-in and flexible access        | later  |

### 4. Tasks

| Task                                                        | Status |
| ----------------------------------------------------------- | ------ |
| VK-3 Own tasks stored in Vikha, with the PM's list imported | next   |
| VK-4 The task board page                                    | later  |
| VK-6 Task spaces                                            | later  |
| VK-10 Recurring tasks                                       | later  |
| VK-11 Jira status moves both ways, when allowed             | later  |
| VK-26 Tasks kept in Vikha                                   | next   |
| VK-27 Time at the moment                                    | later  |
| VK-28 Leaving Jira project by project                       | later  |

### 5. Project management

| Task                                                  | Status |
| ----------------------------------------------------- | ------ |
| VK-29 Charters, change requests and baselines         | later  |
| VK-30 Scope, requirements and quality                 | later  |
| VK-31 Risks and issues                                | later  |
| VK-32 Status reports, stakeholders and communications | later  |
| VK-33 Resources and sourcing                          | later  |
| VK-34 The client cabinet                              | later  |

### 6. Agent

| Task                                      | Status |
| ----------------------------------------- | ------ |
| VK-5 MCP server over the use cases        | later  |
| VK-12 Time tracking from the agent's work | next   |
| VK-35 Delivery by agents                  | later  |

### 7. Team and knowledge

| Task                           | Status |
| ------------------------------ | ------ |
| VK-7 Meetings with transcripts | later  |
| VK-9 Team with closed fields   | later  |
| VK-13 Project knowledge        | later  |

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
