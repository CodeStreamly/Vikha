---
paths:
  - '.claude/**'
  - 'AGENTS.md'
  - 'CLAUDE.md'
  - 'Docs/Quality.md'
---

# One rule per file, short, with no history in it

- One file, one rule, its heading the rule itself in one line. A rule lives in its own Markdown file in a folder of `.claude/rules/` named for its area
  (`workflow/`, `tests/`, ...); Claude Code reads the folders recursively. A rule for some files only carries their
  `paths:` in its front matter, so it loads only when those files are touched.
- The stage `rules` (`scripts/checks/rules_graph.py`) holds the shape: at most `LIMIT` lines (40; that constant is
  the only place of the number), the heading first and only once, every link `<area>/<name>.md` to a rule that
  exists, no orphan (a rule no rule links whose `paths:` match no file). A rule that grows past it is split in two.
  The graph's picture, `Docs/Rules-graph.md`, is redrawn by `uv run python scripts/checks/rules_graph.py --write`.
- What every session reads is held to a budget (`scripts/checks/rules_budget.py`): the rules with no `paths:`
  together, and `AGENTS.md` and `CLAUDE.md` each. A rule about some files gets their `paths:`; a procedure is a skill.
- Short: what to do and why, not a wall of text. A procedure of several steps (taking a design version, checking a
  fix, running the app) is a skill in `.claude/skills/<name>/SKILL.md`, which loads when it is needed; the rule
  keeps one line that points to it.
- Only what an agent cannot find by reading the code. A rule does not describe the code's layout or restate a
  script.
- The current fact, stated once, with no date and no name of who decided it: history lives in git. A change to a
  rule sweeps its stale twins (`AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.claude/skills/`, `Docs/Quality.md`).
- No capitals and no IMPORTANT for weight. A rule that must never be broken is a hook or a deny rule
  (`agents/hooks.md`), not a louder line.
