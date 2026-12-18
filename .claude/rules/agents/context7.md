# Technical facts come from Context7, not memory

Before using a library, framework, tool or platform (its API,
options, defaults, versions, limits), ask Context7 (`resolve-library-id`, then `query-docs`), not memory. In any
unclear situation, Context7 first. A migration or a rollback is written only after Context7 was asked how to do it
right for the PostgreSQL and Supabase versions in use (locks, transactions, how it is undone). Claude Code's own
files (settings, agents, skills, workflows) are changed after their docs page was read. If Context7 has no answer,
say what was not checked.
