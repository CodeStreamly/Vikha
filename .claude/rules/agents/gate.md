# Every stage of the gate is green before a commit

`bash scripts/quality.sh` before every commit; every stage green, and a red stage is answered by fixing the code, not
the gate. Size limits are errors (code files 250 lines, functions 40, complexity 8, nesting 3, three parameters;
`Docs/Quality.md` → size). The commit message: `workflow/commit-messages.md`. A change of documents only since the
last green run runs only the stages that read text, by itself (`Docs/Quality.md` → the commit gate).

A full run takes minutes, so it is run once per commit, on a tree that is already clean:

- **While working**, only what the change touches: the tests of the files changed, `prettier --write` on them, the
  package's `eslint` and `tsc`.
- **Just before the full run**, the fast stages of the packages touched, by name, for instance
  `bash scripts/quality.sh format:prettier server:lint server:typecheck fallow:dupes` (`--list` names them): what
  they catch never costs a second full run.
- **During the full run the tree is not touched**: a file changed under it fails a stage (Stryker reads the lines it
  was given) and the run is not recorded. Starting it is the moment to hand free tasks to workers
  (`agents/parallel-work.md`), before anything is read or planned.
