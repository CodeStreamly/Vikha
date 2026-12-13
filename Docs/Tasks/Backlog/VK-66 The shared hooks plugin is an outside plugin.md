---
id: VK-66
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# The shared hooks plugin is an outside plugin

**Why.** The owner's decision: the shared hooks plugin (agents-core) is an outside plugin Vikha works with, like any other
Claude Code plugin; it is no part of the project. Vikha names it only where Claude Code needs it to run: the plugin
is enabled in `.claude/settings.json` and set up by its own file `.claude/agents-core.toml`. Nothing else in the
repository names it, its folder or its files.

## What changes

1. Rules and docs (`AGENTS.md`, `.claude/rules/workflow.md`, `.claude/rules/errors.md`, `Docs/Quality.md`,
   `Docs/Going-public.md`, the task files in `Backlog/`) stop naming the plugin, its path and its hooks: a rule says
   what holds ("the task list gate refuses ...") and `Docs/Quality.md` → Hooks names the plugin once, as an outside
   dependency with its settings file.
2. The guard hash record covers Vikha's own guard files only. The plugin's own files (`agents-core/...` items) leave
   Vikha's list: the plugin needs a setting for that, or the record moves to a Vikha check that hashes only
   `scripts/checks/`, `scripts/quality.sh`, `.claude/settings.json` and the plugin's settings file.
3. `scripts/quality.sh`, `scripts/checks/*.py` and their tests stop reading the plugin's folder by path
   (`guarded.py`, `session_facts.py`, `todo_list.py`, `read_whole.py`, `defect_nudge.py`, `gate_report.py`,
   `config_rules.py`, `tests/test_core_guards.py`, `tests/test_config_guard_twins.py`, `tests/test_settings.py`,
   `tests/test_shell_guard.py`): a check Vikha needs is its own; one it shares lives only in the plugin.
4. `.claude/approved-weakenings.json` is the owner's: it is changed only by him.
5. The same holds from the plugin's side: the plugin is our own separate project, which any of our agents edits and
   commits, but it names no project that uses it (Vikha or any other) in its code, tests, inventory or plan, and no
   project names it beyond item 1. That cleanup is done in the plugin's repository, as its own change.
6. The plugin's work is not tracked in Vikha: its defects and plans live in its own repository (`core/BACKLOG.md`
   there), and work on it runs in a session started in its own folder, with its own task list, never in Vikha's
   task list (`CLAUDE_CODE_TASK_LIST_ID=vikha`) or `Docs/Tasks/`. A defect of the plugin met while working on
   Vikha goes into the plugin's backlog, not into a Vikha task.
7. Point 6 is held by a check, not only by the rule in `workflow.md`: a quality stage refuses a file in
   `Docs/Tasks/` that names the plugin or one of its hooks (by the plugin's name, its folder, or a point that
   starts with "Core"), and a PreToolUse check on TaskCreate and TaskUpdate refuses an item in this list whose
   subject starts with the plugin's area word (in English or in the owner's language). Test rows first: a plugin
   point refused, a Vikha hook point passes.

## Done when

- `git grep -i -e agents-core -e Agents_Communications` names only `.claude/settings.json`,
  `.claude/agents-core.toml`, `Docs/Quality.md` (one line) and `Docs/Tasks/Done/`.
- The hash question lists only Vikha's files; `bash scripts/quality.sh` is green.
