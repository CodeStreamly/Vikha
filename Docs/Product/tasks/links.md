---
title: 'How do I link two tasks, and what does a link do?'
description: 'The eight kinds of links between tasks, which of them make a task wait, who may link, and what Vikha refuses.'
---

A link says how two tasks belong together: that one waits for the other, or where it came from. It is one link, seen from
both tasks, each in its own words: «Pay» waits for the end of «Cart», so «Cart» holds the start of «Pay».

- **Linking.** In a task's window, «Link to a task» asks how they are linked, which way, and for the other task by its
  key or a word of its title. In the form of a task the links are kept with the rest of it.
- **Links by time.** «Waits for the end of», «starts no earlier than», «ends no earlier than» and «ends once this
  starts». Each says what one task needs of the other before it can be started or finished.
- **Links by meaning.** «Grew out of», «checks», «related to» and «repeats». Nobody waits by them.
- **What holds a task.** A task that waits names, on its card, in its row and in its window, the open tasks it waits for. One
  that is finished, cancelled or, where its start was enough, begun holds nothing any more.
- **Other projects.** Tasks of two projects can be linked. One closed to you is shown as «a closed task», with no key or
  title, to you and to your agent.
- **What is refused.** Tasks that would wait for each other in a circle, a task and its sub-task among them; a second
  link by time between the same two; a task linked to itself. Vikha says which tasks or which link stand in the way.
  A milestone, ongoing work and an invoice's task take no links.
- **Jira's tasks.** «Blocks» of Jira is read and shown as a link; it is changed in Jira. A task of Vikha can wait for one of
  Jira, never the other way.
- **Taking it away.** The link goes from both tasks and can be put back. Both histories say who did it, when and why.
- **Who may.** A link by time: whoever may change the task that waits and sees the other. A link by meaning: whoever may
  change one of the two and sees both.
- **With an agent.** `create_task` and `change_task` add and remove links, `read_task` tells those of a task, and
  `read_statuses_and_types` names the eight kinds with when to choose each.

## Not yet

- Vikha itself marking a task that waits as blocked, freeing it once it can be taken, and telling who does it (VH-834)

Where the truth is: [the kinds](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/links.ts),
[what is refused](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/linkRefusal.ts),
[who may](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/linkRights.ts).
