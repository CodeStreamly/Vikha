# Product decision: what Vikha is

- A tool built for a **project manager**; the team works in it too. The chart (portfolio, projects, people, money,
  charts) exists; the task board, spaces, meetings and the rest are coming (`README.md` → Roadmap).
- **Its main work: order out of chaos, and a warning before the trouble** (`product/foresight.md`).
- **A person never has to work in a terminal**: all is done on the page or through an AI agent, and what would need a
  command is built with one of these instead (`product/the-agent.md`).
- **No company's names, people, clients or data in anything git tracks.** A company is a **workspace**. Test and
  mock data are invented (Acme, Lumen Works, Nadia, Omar...). `scripts/quality.sh public-ready` checks it.
- Vikha is its own product: it never reads another tool's or project's config. Its people come from its own team
  file today, from the workspace's settings later.
- **Every outside service is a replaceable connector**: a tracker, a transcript source, the AI model a workspace
  brings its key for and the AI clients that reach Vikha's MCP server, an error tracker, calendars, exchange rates,
  any service added later. Vikha's core speaks its own words (a task, a meeting, a time-off day, a rate) and never
  names a service; adding one is one more connector, not a change to the core (`architecture/connectors.md`).
