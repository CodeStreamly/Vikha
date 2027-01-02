---
title: 'How does my AI agent find a task?'
description: 'What you can ask your AI client to look for among the tasks, in what order it gets them, and what it is never told.'
---

Ask your client «is there a task about the card payments?» or «what can I give Dana next?», and it gets a short list
instead of the whole plan: a line for each task, which it opens whole only when it needs to.

- **By words.** Every word must be in the task, in any case and also inside a longer word: in its title, labels,
  criteria, description or comments. A task's key finds that task.
- **By what they are.** The project, the status, the type, the priority, the label, the milestone and who does them; the
  statuses, types and [priorities](company-priorities.md) by the company's own names. Of several labels one is enough; a
  label and a person must both fit.
- **What can be started.** Only those that wait on nothing: not finished, with no [link](links.md) that still holds their
  start, and in no status that means waiting or blocked.
- **The order.** The closest to your words come first: «cart» in a title before «cart» in a comment, and «cart» before
  «carts» in the same place. Then the higher priority, in the order of the company's list, then the older task. One that
  nobody chose a priority for stands with the new tasks of its project.
- **What a line says.** The key, the title, the status, the type, the labels, who does it and the tasks that hold
  its start, one closed to you by no key. A status goes by the company's word for it, whatever it came to mean. What a task does not have is left out.
- **How many.** Twenty at a time, or up to fifty when the client asks for them. It is told how many there are in all and
  how to get the next ones; once it changed any of them, it asks from the start again, so that none is passed over.
- **When nothing is found.** It is told so, with the words that are in no task. A name Vikha does not know is told too.
- **Which tasks.** Those kept in Vikha and those read from Jira, as far as Vikha reads them. A task you may not see is
  neither found nor counted, and its project, milestone or label is answered as one that is not there.
- **With an agent.** The tool is `find_tasks`; a client let in only to read has it too. `read_task` then gives one task,
  whole or only the parts it names, and `read_plan` the plan with its days and problems.

Where the truth is: [the search](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/tasksFound.ts),
[what may be asked](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/taskAsk.ts).
