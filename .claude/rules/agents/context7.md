# Technical facts come from Context7, not memory

A library's, tool's or platform's API, options, defaults, versions and limits are read in Context7
(`resolve-library-id`, then `query-docs`), not recalled; when unsure, Context7 first.

- **When**: before code that uses it, a plan, a technical decision or a brief to an executor; in a review of such
  code; before it is told to the owner or another session.
- **A brief** carries the dated facts read, or the line `Outside facts: none`.
- A migration: `database/migrations-from-the-docs.md`. Claude Code's own files: after their docs page was read.
- No answer: the vendor's page; what was not checked is said.
