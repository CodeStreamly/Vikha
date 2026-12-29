---
title: 'How to ask for time off, and what happens then'
description: 'Asking for days or hours off, what whoever decides sees, what the answer changes, and how to take it back.'
---

You ask on «People», whoever may decide approves or declines there, and only approved time off changes the plan.
Vikha sends nobody a message: the request and its answer are seen on the page.

- **Asking.** «Ask for time off» on «People»: the reason (leave, sick, unpaid or other), the first and the last day, a
  note if you want one. «Part of a day only» takes hours of one day, at most your working day. Days already past can be
  asked for.
- **Days of leave.** When the company set how many you have a year, the form shows how many are left. Only «Leave»
  uses them, by your working days without public holidays. Asking for more than is left is allowed, and is said.
- **While it waits.** The request stands above the chart, for you and for those who decide. Its days are marked in your
  row, which you have [while you have open work](load.md). Your load stays as it was, and colleagues see nothing.
- **Deciding.** The request opens with the tasks and milestones on those days and the load of each week, now and with
  the time off. Then «Approve», or «Decline…» with a reason, which is required. Vikha moves no work by itself.
- **Approved.** The hours you can work go down. Omar works 40 hours a week, has 24 planned for the next one and asks
  for its Thursday and Friday: until the answer the week reads «24/40 h», once approved «24/24 h». Colleagues now see
  who is away and when, not why. A connected team calendar that Vikha may write to gets the name and the days.
- **Declined.** Nothing changes in the plan. Until its last day passes the request stays in your card, which your
  name in your row on «People» opens, with the reason inside. It is not reopened: ask again.
- **Changing your mind.** «Withdraw» in the request takes it back, waiting or approved, until its last day has passed.
  To change one that waits, withdraw it and ask again. Whoever decides can change or cancel approved time off.
- **Who may.** Everybody on the team asks for themselves; a client does not. From the start the owner
  decides; a role can open it to others, for the people of their projects or for everybody. What such a person enters
  is approved at once.
- **With an agent.** `read_people` tells time off and whether it is waiting, approved or declined, as far as you may
  see it. `add_time_off` asks, or enters it at once for one who decides; `decide_time_off`, `change_time_off` and
  `withdraw_time_off` do the rest, by the same rules.

## Not yet

- Being told in Vikha of what waits for you or was answered (#486), and on your phone while Vikha is closed (#723)
- A person invited into a company with no tracker: the button is there, and the request is refused (#497)
- A warning that the days off make a task and its payment late, with who could take the task (#809)

Where the truth is: [asking and deciding](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/keepingTimeOff.ts),
[who sees it](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/seenTimeOff.ts),
[days of leave](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/leaveDays.ts).
