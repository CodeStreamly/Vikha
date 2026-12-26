---
paths:
  - 'apps/*/server/src/interface/**'
  - 'apps/*/server/src/application/**'
  - 'apps/*/server/src/domain/**'
  - 'apps/*/web/src/presentation/**'
---

# A sign-in ends only on this copy, on a page it lists

- **A sign-in's answer goes only to the copy's own addresses**, its workspaces' among them where its settings give
  them names (`domain/copyHosts.ts`), by a state the copy signed within ten minutes
  (`application/signInReturns.ts`); any other goes to the page's refusal.
- **A sign-in ends only on a page of this copy**: the one it started from, when `domain/returnPage.ts` lists it,
  checked as it starts and again as it ends; anything else ends on the start.
- **An account that lets Vikha in to its calendars answers the same way**, at the sign-in's registered address, and
  signs nobody in: what it gave is kept only for the person who began it in that browser (`interface/teamCalendar.ts`).
- **An account in no workspace ends on the start of the copy's own address**, wherever its sign-in began, a
  workspace's address too: what is its own is all there. That address is the copy's own setting
  (`interface/places.ts` → `homeStart`), never the request's (`security/account-in-none.md`). On a copy on its own
  machine it ends on the start of the address it began at, which shows the same (#766).
- A page is listed there only when opening it does nothing but show it: never one that sends the browser on or changes
  something on a GET.
