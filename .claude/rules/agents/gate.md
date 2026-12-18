# Every stage of the gate is green before a commit

`bash scripts/quality.sh` before every commit; every stage green, and a red stage is answered by fixing the code, not
the gate. Size limits are errors (code files 250 lines, functions 40, complexity 8, nesting 3, three parameters;
`Docs/Quality.md` → size). The commit message: `workflow/commit-messages.md`.
