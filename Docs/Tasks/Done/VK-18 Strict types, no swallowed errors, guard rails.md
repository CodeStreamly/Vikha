---
id: VK-18
created: 2026-12-08
needs: []
milestone: Foundation
design: none
---

# Strict types, no swallowed errors, guard rails

**What.** Every rule about types, errors and size is held by something that cannot be skipped: a hook at the moment of
writing, a stage of `scripts/quality.sh`, or a test. No `any` in any form (a hook on new text, ESLint, `type-coverage
--strict --at-least 100` for the page and the plugin, mypy's `disallow_any_expr` for Python). No swallowed error
(`vikha/no-swallowed-error` with typescript-eslint's promise rules, `scripts/checks/swallowed.py`, the same hook). One
`ErrorReporter` port on the server and the page, with a stderr JSON adapter by default and OpenTelemetry (OTLP) by
configuration, vendor code only in `infrastructure/telemetry/`; uncaught errors reported; reports scrubbed of money,
tokens, emails and `Authorization` values; HTTP errors by class (4xx readable, 500 with a code and a report); a
request id in every log line, report and 500 body. Size limits as errors (files, functions, tests, complexity, depth,
parameters, nested callbacks), with the Python over the limits in a ratcheting baseline until VK-16. Guard hooks
refuse weakening a gate's configuration, weakening a test, and skipping git's hooks; a post-write hook hands the
linters' findings back at once. Trap tests prove each gate refuses its violation. Rules: `.claude/rules/errors.md`,
`types.md`; the hooks and stages: `Docs/Quality.md`.

**Done when.** Each item above has its gate, wired in `.claude/settings.json` or `scripts/quality.sh`, and a test that
tries the violation and sees it refused; the TypeScript meets the size limits with no baseline; the Python baseline
holds only what was over the limits, and VK-16 needs this task and empties the baseline; `bash scripts/quality.sh`
is green.
