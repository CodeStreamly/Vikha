---
title: 'What does a role give?'
description: 'How a role is made of ticks, the ready ones, changing them or adding your own, and what you can give to others.'
---

A role is a name and the rights ticked in it; the name alone opens nothing. You set roles in the company's settings,
«Team and access», «Roles».

- **What is ticked.** For each kind of data, such as tasks, client payments, people's contracts or time off: sees,
  creates, changes, deletes, decides. What is not ticked is closed, and is not sent to the person's browser.
- **Whose.** A tick reaches the projects the person is given, or all of them; what is about people reaches the people of
  those projects, or everybody. Some kinds can be opened only to a person's own.
- **What everybody has.** On the team you see your own card, terms, load and time off, work on your own tasks and ask for
  time off, whatever your role.
- **Ready roles.** Project manager, sponsor, client, product owner, team member, resource manager, project office,
  observer and finance. Each opens as a table that says what it gives. One you changed can be put back as it was.
- **Your own roles.** A new one starts as a copy of another: name it, then tick. Two managers with different rights are
  two roles, say one who sees the budget and one who does not.
- **Before you save.** You read which rows changed and how many people on how many projects it touches. The change reaches
  them at once, and their agents too.
- **Deleting one.** You choose which role its people get instead, so nobody is left without one. A ready role is not
  deleted.
- **Who may.** The owner, who sees and changes everything. Whoever has a role that opens «Roles» gives and takes away
  only what they have themselves, and never changes their own access.
- **With an agent.** None yet: an agent works under the rights of its person and changes nobody's.

## Not yet

- Several roles for one person, another role on each project, and one person's exception to a role (#439)
- The resource manager's role given to somebody: it needs teams of people, which Vikha does not keep yet (#439)
- A client let into a project (#442)
- Roles changed by an agent, with a person's yes (#815)

Where the truth is: [what each kind and ready role is](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/roleKinds.ts),
[what a member may do](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/rights.ts),
[who may give what](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/rolesPassed.ts).
