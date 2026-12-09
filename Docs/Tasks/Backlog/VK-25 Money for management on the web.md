---
id: VK-25
created: 2026-12-09
needs: [VK-24, VK-8]
milestone: Money and load
design: ask-2026-12-08-workspaces-access; docs/backend.md 4
---

# Money for management on the web

**What.** The company's management opens Vikha themselves: the deployment `Docs/Stack.md` decides
(codestreamly.com/vikha, Vercel + cloud Supabase) with the first workspace's data moved there, and the role
`finance` / `manager` per person, with the plan built by `GanttAccess.apply` on the server.

**Done when.** A manager signs in with Google and sees the portfolio, people's load, the P&L, the payment schedule
and pay; a member without the money area gets no money from any endpoint.
