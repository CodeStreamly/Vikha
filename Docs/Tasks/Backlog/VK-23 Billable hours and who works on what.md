---
id: VK-23
created: 2026-12-09
needs: [VK-16]
milestone: Money and load
design: ask-2026-12-09-billable-pnl; ask-2026-12-09-host-contract (4th note, item 4)
---

# Billable hours and who works on what

**What.** What the plan needs from the time sources so the page can say who worked on what and what it earned:
`worklogs[].billable` from Activity Timeline's worklog category (`GET /rest/api/1/worklogs?start&end&projectKey&category`,
categories from `GET /rest/api/1/worklog/categories`, category 0 is Billable; a token kept like the Jira one; absent
where there is no Activity Timeline, then the project's rule decides); `worklogs[].enteredAt` from Jira's worklog
`created`; in `items[].history` the changelog's `timeoriginalestimate` (`field: 'estimate'`, hours) and status
changes. `projects[].paid` on a plan built without money.

**Done when.** «People» shows each person's billable utilization for the last ended month and its tooltip (available,
logged, billable, not billed, not logged); the P&L has «Not billed» on paid projects and the bench; «Time written late»
and «Estimate written after» read real data; with Activity Timeline unreachable the refresh still works and the
project's rule is used, with the reason logged.
