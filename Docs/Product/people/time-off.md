---
title: 'How to ask for time off, and what happens then'
description: 'Asking for days or hours off, what whoever decides sees, what the answer changes, and how to take it back.'
---

You ask on «People», whoever may decide answers there, and only approved time off changes the plan. Nobody is sent a
message: the request and its answer are seen on the page.

- **Asking.** «Ask for time off» on «People»: the reason (leave, sick, unpaid or other), the first and the last day, past
  ones too, and a note if you want one. «Part of a day only» takes hours of one day, at most your working day.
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
  To change one that waits, withdraw it and ask again. Whoever may decide on yours can change or cancel it once approved.
- **Who may.** Everybody on the team asks for themselves; a client does not. From the start a project manager decides
  for the people of their projects, and the owner for everybody; a role can open it to others. One yes is enough. What
  you enter for a person you may decide on is approved at once, and so is the owner's own; nobody else decides on theirs.
- **With an agent.** `read_people` tells time off and whether it is waiting, approved or declined, as far as you may
  see it. `add_time_off` asks, or enters it at once where you may decide; `decide_time_off`, `change_time_off` and
  `withdraw_time_off` do the rest, by the same rules.

## Not yet

- Who agrees and who is only told, set for each kind (#827): the settings name the owner, a manager’s yes counts the same
- Time off with no last day yet, or your own approved one changed (#827): each is refused with what to do instead
- Being told in Vikha of what waits for you or was answered (#486), and on your phone while Vikha is closed (#723)
- A warning that the days off make a task and its payment late, with who could take the task (#809)

Where the truth is: [asking and deciding](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/keepingTimeOff.ts),
[who sees it](https://github.com/CodeStreamly/Vikha/blob/main/apps/gantt/server/src/domain/seenTimeOff.ts),
[days of leave](https://github.com/CodeStreamly/Vikha/blob/main/packages/domain/src/leaveDays.ts).
