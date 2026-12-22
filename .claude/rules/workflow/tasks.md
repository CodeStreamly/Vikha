# Every task is one issue on the GitHub board

- A task is an issue on the GitHub board (CodeStreamly project 1), created there only; its id is the issue number,
  its status the board's Status column (Todo, In Progress, Blocked, Paused, Done, Released, Cancelled). No work
  starts without one, apart from a defect fixed on the spot (`agents/defects.md`) and a small change to the checks or
  the docs (a `fix`, `chore` or `docs` commit).
- A feature that changes a screen starts on the board's Design view: the design session files it from the owner's
  business requirement as Elicited, draws it in Design Definition, shows it to him in Validation, and sets it to Todo
  once he accepts it and its design version is out; only then is it Dev's (the Dev view), unless the owner says to
  build it first (`code-documentation/design-marks.md`). A defect or a technical task starts in Todo.
- It is started, closed, blocked and paused by the skill `move-a-task`; its copy to read is `Docs/Tasks/`
  (`workflow/task-copy.md`), pulled before picking a task.
- Every task is a sub-issue of one epic (type Epic, titled `Epic: <area>`); a task that fits no epic gets a new epic.
- A new task is cut only from an agreed decision or a design record; anything else is a question to the owner.
- A feature is written by the skill `create-business-requirements`, in the feature form's shape (3 to 7 criteria
  `ACn. When ..., Vikha ...`), a defect by `create-bug-report`: no issue is written by hand. Each criterion is checked
  by a test that carries its number (`test('AC2: ...')`), written first. A feature issue not yet in that shape is
  rewritten when it is taken.
- The order: first a security hole (`agents/defects.md`), then the tasks that guard the work itself (hooks, gates,
  the rules agents follow), then infrastructure, then product. Within a group, the lowest-numbered task in Todo whose blockers are done, unless the owner names one.
