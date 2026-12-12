@AGENTS.md

# Claude Code only

Everything above is for every agent. What only Claude Code adds:

- **Hooks** are wired in `.claude/settings.json`; each script in `scripts/checks/` says in its docstring what it
  refuses or reminds and why. The table of all of them: `Docs/Quality.md` → Hooks. A refusal names the rule; fix
  the code, not the hook. A weakened gate can be allowed only by the owner, by hand, in
  `.claude/approved-weakenings.json`, which no agent writes: stop and ask him. The guard hashes in that file are
  recorded only on his yes (`.claude/rules/workflow.md` → Guard changes).
- **Rules** in `.claude/rules/` load by the `paths:` in their front matter when you touch matching files; the
  reading list above names the ones to read first.
