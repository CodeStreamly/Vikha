---
id: VK-12
created: 2026-12-08
needs: []
milestone: Agent
design: none (a settings and day-summary screen later)
---

# Time tracking from the agent's work

**What.** A developer says «take this task» and the time is tracked by itself, so nobody fills in worklogs by hand.
A Claude Code plugin (`plugins/vikha-time`), installed once per machine, so it works in every repository the
agent opens: `/take <key>` makes a task active (else the key comes from the branch name), hooks record each prompt
and the end of each turn, a gap over 15 minutes is a pause, `/pause` ends a stretch, `/time` shows today per task.
Steps:

1. Record only, to `~/.vikha/time/events.jsonl`; try it for a week on one project and compare with real hours.
2. A day summary the developer corrects and confirms; then a Jira worklog in their name.
3. Through Vikha (VK-5): time entries written through `onWorklogSave` (VK-27), Jira worklogs as a connector.

**Open.** The person's time, not the machine's: two agents at once must not count double. Work without the agent
(calls, review) is added by hand. Cloud sessions do not run a plugin from the developer's machine.

**Known defect.** `plugins/vikha-time/hooks/register.ts:165`: the `/take` help shows an old workspace's ticket key
as its example; it becomes an invented one (`DEMO-1`) with the plugin's first tests, which the TDD hook asks for.

**Done when (step 1).** A week of records on one project; `/time` matches the real hours closely enough to decide
on step 2.
