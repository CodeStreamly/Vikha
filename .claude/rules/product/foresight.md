---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'ee/**'
  - 'deploy/**'
  - 'Docs/**'
  - 'README.md'
---

# Product decision: order out of chaos, and a warning before the trouble

Vikha is a system that runs a project, not one more tracker: a tracker holds tasks and waits to be asked, Vikha says
what is coming and what to do about it. This is its most important part.

- **Links.** A record says where it came from and what rests on it: a meeting, a decision, a task, a milestone, a
  payment, a person. A record with no place among them is shown as such until a person gives it one.
- **One principle, not a list of cases.** Whatever changes, Vikha follows the links from it to the end and says in one
  warning what it moves, by how many days and what sum. Somebody ill (#809) or a task over its estimate (#812) are only
  the first examples: a new kind of event joins the same way through, never as a feature apart.
- **What follows for certain is done at once**, told and written into the history (`product/vikha-does-it-itself.md`), as
  when the last task that held another is finished (`product/tasks.md`).
- **What no rule foresees is found by the agent inside**: it looks over the projects every day and says what is new
  before anybody asks (#813), naming the records it rests on. Days and sums come from rules; a guess is told as one.
- **Ways out are offered**, each with its reason: somebody free and in the context, since they worked on the same part
  of the product; help with a part of it; a later day; extra hours on a day off, only if the person agrees. Between
  them a person decides.
- **Each role has its own prompts.** The manager: what may go wrong and the way out. The owner: how the company stands,
  when the money comes, what threatens it and what is being done (#811). A developer, who works with agents: which task
  matters most now and why (#814), as handy from a terminal as on the page.
- Each is told only what they may see: who may not know the reason of an absence reads only that somebody is away
  (`product/time-off.md`), and who sees no money reads no sum.
