---
title: 'AI agents'
description: 'Letting Claude, ChatGPT or another AI client read your plan and record in it, under the rights you have yourself.'
---

Each person connects their own AI client, and it works in Vikha for them. Yours sees only what you see.

- **Connect.** The address and the steps are in «My settings» → «Connections», for everybody in the company but one
  whose role is client. More: [Install Vikha](../../deploy/INSTALL.md#connect-an-ai-agent).
- **Choose where it works.** Vikha's own window lists the companies you are signed in to in this browser. You tick one,
  several or all, give each «Read only» or «Read and record», and may sign in to one more from there. Connecting the
  client again changes the choice: where you take the tick off, it is disconnected. A company made later is not added by
  itself. A client connected at a company's own address works in that company alone.
- **What it can read.** The plan with its problems, the team with load and time off, the payments, the purchases and the
  company's other costs, the currency rates, the company's statuses, types and priorities with the tasks that have one of
  them, the projects Jira shows, the tasks [it looks for](tasks/found-by-an-agent.md), and one of them whole or only the
  parts it asks for. It also [saves a copy](agents/copies.md) of it to a file.
- **What it can record.** Money received, a payment, a purchase, another cost of the company and time off: entered,
  changed, taken away and brought back. A person's card without what was agreed with them, a decision about a problem,
  the statuses, types and [priorities](tasks/priority-and-labels.md), a project made (in Vikha or from Jira) or changed,
  and a [task kept in Vikha](tasks/in-vikha.md): made, changed and commented on.
- **It is recorded at once.** A client allowed to record writes straight into Vikha, without your yes there, and the
  history says that an agent did it for you.
- **See and stop.** The same page, in whichever company you open it, lists each client you connected with its companies.
  In each you change what it may do or disconnect it, and you add a company or disconnect it from all. Less access needs
  no sign-in; more does, in that company. One who may edit the company's settings gives everybody's clients less or
  disconnects them, in that company alone; more is given only by the person who let the client in.
- **A key for an agent on a server.** For one with nobody beside it. The owner issues it in the settings, and it works
  with the owner's rights.
- **Told of events.** A client that can listen is told when a milestone moves or is late, when money comes or is due,
  when something is bought or another cost is recorded, and when a person has too much work.

## Not built yet

- The rest of what you do on the page, done by the agent too: people's rights, pay and the settings (#815)
- Your yes in Vikha to a change of money, pay or rights and to a removal your client asked for (#487)
- Your own tasks listed, made and moved by an agent (#8), and tasks taken from a queue (#278)
- An agent of the company's own, on its key (#164), and a chat with it (#153)
- Spending of agents (#293), and limits on it (#283)
- Vikha in the lists of connectors and plugins of the clients (#513)
