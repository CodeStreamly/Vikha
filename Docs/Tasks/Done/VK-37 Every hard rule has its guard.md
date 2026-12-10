---
id: VK-37
created: 2026-12-10
needs: []
milestone: Foundation
design: none
---

# Every hard rule has its guard

**Why.** A rule in `CLAUDE.md`, `AGENTS.md` or `.claude/rules/` is context the model usually follows, with no
guarantee; a hook or a gate runs every time (Claude Code docs: best-practices, "deterministic and non-deterministic
instructions"; memory, "context, not enforced configuration"). Agents break rules. So every rule with no exceptions
gets a guard: an exact sign is caught by a command hook or a quality stage, a judgement by a hook of type `prompt`
or `agent`. A rule broken twice becomes a guard; a guard on a mere preference is removed.

**What.**

1. A table in `Docs/Quality.md`: every "never" / "always" / "must" of `AGENTS.md`, `CLAUDE.md` and
   `.claude/rules/*.md`, and the hook or stage that enforces it, or "judgement" and how it is checked. Every
   technical fact about Claude Code's hooks is read from the live docs (Context7 or code.claude.com) at the time.
2. Close the gaps found on 2026-12-10:
   - `apps/gantt/design-system/` is never edited by an agent (`design.md`: never patch the bundle). Only taking a
     new version from the designer replaces it, as a whole, with its `VERSION.json`.
   - No `TODO`, `FIXME`, `XXX` and no `eslint-disable` or other lint directive in our code (`code-documentation.md`),
     unless ESLint already refuses them: check first, and say which.
   - Any other exact-sign rule the table finds unguarded.
3. Decide the judgement rules (SQL parameters always bound, a token never logged, the server sends only what a
   person may see, a sibling adapter is not a source, Context7 for every technical fact, a nearby pattern is a
   hypothesis): which get a `prompt` Stop hook or a review stage, at what cost per answer, and which stay rules.
4. Instructions state the current fact once: no dated attributions ("owner, 2026-12-10", "the owner decided"), no
   story of how a rule came to be; history lives in git. Clean `CLAUDE.md`, `AGENTS.md`, `.claude/rules/` and the
   hooks' messages, and add a guard that refuses such a line in them (Claude Code docs, memory: keep instructions
   short and specific; best-practices: keep CLAUDE.md short).
5. Each new guard has tests in `scripts/checks/tests` (an attempt to break the rule is refused; a legitimate change
   passes) and its row in `Docs/Quality.md` → Hooks.

6. A defect is fixed (test first) or marked (`@knownIssue`, `@refactor`, a task file) in the same answer, never
   left as an offer to fix it. Nudge.
7. Questions to the owner go only through AskUserQuestion, never typed at the end of an answer. Nudge.
8. Levels: deny for a false "green" or "committed", weakened gates, design-system edits, a migration without
   Context7 and any database destruction (the local one included: it holds live data); nudge for the soft checks.
   A database guard of its own on Bash.
9. A message from another agent session is answered: questions answered, proposals done or declined with the
   reason, the sender told. Nudge on the prompt.
10. "Along the way: ..." after an answer whose local commands printed errors; only counts and own command text
    reach the hook's context, never tool output. Nudge.
11. Findings about hooks and rules go at once to every other agent session working on hooks, each directly. Rule.
12. After an edit to rules or hooks, the stale twins of the change are swept and the answer ends with "Swept: ...".
    Nudge. Items 10 and 12 look at this answer only (since the last stop), not the whole turn: an answer to a peer
    message does not start a turn.
13. One source of truth: hooks are described by their docstrings and wired in `.claude/settings.json`; the Hooks
    table in `Docs/Quality.md` is generated from them and checked by a quality stage; `CLAUDE.md` and the rules
    name the enforcing script and do not restate it.

14. A defect noticed in an answer is fixed in that answer when it is small (a few files, no owner decision); a task
    file is only for work bigger than one answer or waiting on the owner. The "Along the way" nudge does not accept
    "recorded as a task" for a small defect. Each class of defect found while working becomes a check that passes
    or fails, not more wording.
15. Any language: the answer checks (green / committed claims, unchecked points, offers instead of fixes, questions
    typed in text) also run as a prompt-type Stop hook that judges by meaning in any language; the keyword checks
    stay only as a fast path. Guards on tool calls never allow because a word is unknown: unknown means ask or deny.
    Tested with answers in a language the patterns do not know.

16. The offers fast path also catches deferrals: "on your word", "when you say", "po vashemu slovu", "kogda skazhete"
    (in Cyrillic), and a fix verb before the modal ("zakryt dyry mozhno dvumya sposobami"). Every hook script has
    tests: a check fails when a script in `scripts/checks/` that `.claude/settings.json` runs is missing from the
    coverage source list.

17. A file the owner names by path in his message is read whole before the answer: the Stop check finds absolute
    paths in the owner's own prompt and asks once (a block with the reason) when this answer's Read calls (offset and
    limit, from the transcript) do not cover every line of that file. A big file may be read in parts; grep, sed -n,
    head and cut never count. No words are matched, so it works in any language.

18. Common sense, judged by the prompt-type Stop hook of item 15: an answer is sent back when its conclusion, blocker
    or task demands what cannot or need not be done, contradicts its own cited source, or answers a different
    question than the one asked. Any language.

19. No access claimed without a try: an answer that says something is out of reach (no access, not visible,
    unavailable, cannot reach; either word order; English and Russian on the fast path) gets a nudge when no tool
    call in this answer returned an error (counted from `is_error` and status signals like 403, 404, Not Found,
    Forbidden; never copying the output). The prompt-type Stop hook of item 15 asks for the very call tried and its
    error, in any language.

**Decision on the judgement rules (item 3).** One hook of type `prompt` on Stop judges the answer's own claims by
meaning in any language (items 15, 18, 19): a prompt hook sees only the hook input, so it can judge the final
message but not the code. No `agent` hook: it runs a subagent of up to 50 turns on every answer (Stop fires on every
answer), its default timeout is 60 s and the docs list it as experimental. The code rules stay with the gates and
review: SQL parameters are bound (Ruff `S608`); a token never logged, the server sends only what a person may see,
a sibling adapter is not a source, Context7 for every fact and a nearby pattern as a hypothesis stay rules, checked
by the endpoint and adapter tests and by review (the migration case of Context7 is held by
`session_facts.py migration`). The full table: `Docs/Quality.md` → Every hard rule and what holds it.

**Done when.** The table has no "never" / "always" without a guard or a written reason; every new guard is tested
and recorded in the guard manifest; `bash scripts/quality.sh` is green.
