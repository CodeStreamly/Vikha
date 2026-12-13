---
id: VK-65
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# A new dependency is refused until its research is recorded

**Why.** `AGENTS.md` → "A technical decision is researched, then recorded": a library, service or tool is chosen
only after research done now (the candidates, whether each is alive, what people who run it write) and recorded in
`Docs/Stack.md` with its sources and the date they were read. A rule with no exceptions is enforced by a hook, not
only by text (Claude Code docs: Best practices → Enforce the rules that can't have exceptions).

**What.** A check in the shared core (agents-core), set per project in `.claude/agents-core.toml` (`[deps] record =
"Docs/Stack.md"` and the manifests to watch):

1. PreToolUse on Edit, Write and Bash: a new name in a dependency manifest (`package.json` dependencies and
   devDependencies, `pyproject.toml`, `requirements*.txt`), or an install command that adds one (`pnpm add`,
   `npm install <name>`, `uv add`, `pip install <name>`), is refused unless the record file names the package in a
   line with a source link and a read date.
2. The refusal says what the record needs: the candidates compared, the latest release and its date, the link and
   date of each source.
3. A version bump of a package already recorded passes; removing a package passes.
4. The same check runs as a quality stage, so a change made outside an agent is caught too.

**Done when.**

- Tests in the core: a new package without a record is refused, with a record passes, a bump passes, an install
  command is read like a manifest edit; the core suite and its size check green.
- Vikha's `Docs/Stack.md` holds a record for every package its manifests list today, written from research done
  then, not copied from memory.
- The guard review and the owner's hash record are done (`.claude/rules/workflow.md` → Guard changes).
