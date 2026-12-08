# Tasks

Vikha's own tasks, one Markdown file each. No epics, no stages: a task is in `Backlog/` until it is done, then it
moves to `Done/` (`git mv`) unchanged. Search `Done/` before starting something next to it.

- File name: `VK-<n> <title>.md`; the next number is one more than the highest in both folders.
- Front matter: `id`, `created`, `needs` (ids that must be done first, may be empty), `design` (the designer's
  thread or drop it builds on, or `none`).
- Body, short: **What**, **Done when**, **Out of scope** (only when it helps).
- A task is cut from an agreed decision or a design drop; anything not agreed is a question to the owner, not a task.
