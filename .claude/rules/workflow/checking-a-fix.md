# A fix is checked with what it touches

A fix that makes the reported case work and breaks the one next to it is not a fix. Before a fix is called done, list what the changed code reaches (its callers, the other states of the same thing, the action that undoes it), then check the reported case, the way back (collapse and expand, open and close, add and remove), the neighbours and the edges, and leave a test that fails on the defect.

The steps: the skill `check-a-fix` (`.claude/skills/check-a-fix/SKILL.md`).
