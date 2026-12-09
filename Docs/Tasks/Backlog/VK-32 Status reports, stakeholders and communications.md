---
id: VK-32
created: 2026-12-09
needs: [VK-19]
milestone: Project management
design: canvas-2026-12-08-stakeholders, canvas-2026-12-09-communications, -comms-consistency
---

# Status reports, stakeholders and communications

**What.** `statusReports` (a sent one keeps its `figures`), `stakeholders`, `commPlan`, `commLog`
(`onReportSave`, `onStakeholderSave`, `onCommSave`, `onCommSent`). Sending makes a Gmail draft in the sender's own
mailbox; the host never sends mail.

**Done when.** A project's status report is built from the live figures, «Send» makes a draft in the owner's Gmail,
and the sent report later reads exactly as it went.
