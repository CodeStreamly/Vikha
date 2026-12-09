---
id: VK-34
created: 2026-12-09
needs: [VK-8, VK-19, VK-29, VK-32]
milestone: Project management
design: canvas-2026-12-09-client-cabinet; docs/backend.md 4
---

# The client cabinet

**What.** A client (role `client`, their projects) opens only reports, acceptance, change requests and charters,
and only decides: acceptance.accept / reject, request.decide, charter.approve / close. The plan sent to them holds
sent reports only (their `figures`), no money, no people's cards, no problems; the server refuses any other write.

**Done when.** A client signs in, accepts a milestone and the owner sees «Time to invoice»; any other write from
the client is refused by the server.
