# Vikha

**A planning chart for a project manager and the team: milestones, the work under them, each person's load, the
problems and the money, in one view, over your task tracker or Vikha's own tasks, with an MCP server for AI agents.**

[//]: # 'x-release-please-start-version'

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.26.0)](CHANGELOG.md)
![Status: early](https://img.shields.io/badge/status-early-orange.svg)
[![Docs](https://img.shields.io/badge/docs-docs.vikha.codestreamly.com-c8102e.svg)](https://docs.vikha.codestreamly.com)
[![Downloads](https://img.shields.io/github/downloads/CodeStreamly/Vikha/total.svg)](https://github.com/CodeStreamly/Vikha/releases)

[//]: # 'x-release-please-end'

> **Installing Vikha, or asked to by a person? AI agents start at [`deploy/INSTALL.md`](deploy/INSTALL.md)**: one
> line installs Vikha, asks nothing and opens it in the browser. Look for no Vikha on the machine first: the line finds
> one itself and says so. People run the same line. To work on Vikha's code instead, read [`AGENTS.md`](AGENTS.md).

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

## How light a copy is

[//]: # 'footprint-start'

Measured on release **0.26.0** (2027-01-01) on a GitHub-hosted `ubuntu-24.04` runner (4 CPUs, AMD EPYC 9V45 96-Core Processor, 16 GiB, Ubuntu 24.04.5 LTS, x86_64), on a new copy with the demo workspace open. The image takes **319 MB** unpacked.

| At rest            | Memory  | CPU, of one core |
| ------------------ | ------- | ---------------- |
| The server         | 118 MiB | 0.2 %            |
| The database       | 43 MiB  | 0.8 %            |
| The other services | 101 MiB | 0.5 %            |

[//]: # 'footprint-end'

The other services are the updater behind the update button, the daily dumps and the one that hands the app the copy's
files. Each release measures these numbers before it is merged, and the measure fails when one of them jumps:
[`scripts/checks/footprint.sh`](scripts/checks/footprint.sh) measures any machine the same way.

## Quick start

Vikha runs today as a local server and its page, on PostgreSQL from a local [Supabase](https://supabase.com) stack.
You need Docker (or OrbStack), the [Supabase CLI](https://supabase.com/docs/guides/cli), the Node release
[`.node-version`](.node-version) names with pnpm, and [uv](https://docs.astral.sh/uv/).

```sh
git clone https://github.com/CodeStreamly/Vikha.git && cd Vikha
bash scripts/setup.sh                 # once: dependencies and the git hooks
cp apps/gantt/.env.example apps/gantt/.env   # once: development's settings
bash scripts/seed.sh                  # the database, its role, the server and the page
open https://vikha-dev.local
```

Development runs only on invented data: the demo studio, which the first person to sign in makes by starting their
workspace from the example.
`scripts/seed.sh` run again starts it over, after asking. A team that uses Vikha
runs its own copy from a released image, with its own database, secrets and dumps, in a folder of its own:
[`deploy/README.md`](deploy/README.md). [`apps/gantt/README.md`](apps/gantt/README.md) says how the app is run in
development.

## The stack, in short

TypeScript everywhere: a page drawn only with the Vikha design system, a Hono server on Node, shared domain types,
PostgreSQL, and an MCP server for AI agents inside the same server
([`deploy/INSTALL.md`](deploy/INSTALL.md#connect-an-ai-agent)). A team's copy runs in Docker
([`deploy/README.md`](deploy/README.md)). The versions in use are the catalog's (`pnpm-workspace.yaml`).

Versions follow SemVer, one version for the server and the page, `0.x` until the first team runs its own copy; releases and
[`CHANGELOG.md`](CHANGELOG.md) are made by release-please from Conventional Commit messages
([`.claude/rules/versioning/`](.claude/rules/versioning/)).

## Roadmap

The tasks are kept in Vikha itself, in the hosted copy of the people who make it; where Vikha is going is told in [`Docs/Direction.md`](Docs/Direction.md).

## Plugins

[`plugins/vikha-time`](plugins/vikha-time): a Claude Code plugin that records the time a person works with an agent,
per task (#15). It has its own version and changelog.

## Support Vikha

Vikha is free and built in the time its author finds for it. If it saves you hours of spreadsheets and status
meetings, a coffee helps spend more of those hours on it:

- **USDT TRC20:** `TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3`. Send USDT on the TRC20 (Tron) network only: a coin or
  a network other than these is lost. Every transfer is public on
  [Tronscan](https://tronscan.org/address/TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3/transfers).

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md): how work is
picked from the tasks, the quality gate (`bash scripts/quality.sh`, how quality is held:
[`Docs/Quality.md`](Docs/Quality.md)), the commit format and the contributor licence agreement. Coding agents start
with [`AGENTS.md`](AGENTS.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report vulnerabilities
privately as [`SECURITY.md`](SECURITY.md) says.

## License

[GNU Affero General Public License v3.0](LICENSE). Anyone may run, study and change Vikha; whoever offers a changed
Vikha as a service to others must publish their changes under the same licence. The `ee/` folder, when it holds
anything, is under the [Vikha Commercial License](ee/LICENSE.md) instead: Vikha is open core, and everything
outside `ee/` builds and runs with that folder deleted. The design system's build in `apps/gantt/design-system/` is under [a licence of its own](apps/gantt/design-system/LICENSE): it may be used, unchanged, only as part of Vikha; its sources are not published. Copyright Ievgen Chugunov, doing business as CodeStreamly. "Vikha" is a name of CodeStreamly; the licences cover the code, not the name.
