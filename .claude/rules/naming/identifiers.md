---
paths:
  - 'apps/**/*.ts'
  - 'packages/**/*.ts'
  - 'plugins/**/*.ts'
  - 'scripts/**'
---

# Identifiers follow each language's case

| What             | Python                                                             | TypeScript                                              |
| ---------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| a use case       | a verb phrase: `record_receipt`, `build_plan`                      | the same: `recordReceipt`, `buildPlan`                  |
| a port           | the thing it provides: `PaymentsStore`, `Clock`                    | the same, no `I` prefix                                 |
| an adapter       | the technology and the port: `PostgresPaymentsStore`, `JiraSource` | the same: `HttpPlanSource`                              |
| a type           | a noun: `Payment`, `Receipt`, `PlanItem`                           | the same                                                |
| a constant       | `UPPER_SNAKE`                                                      | `UPPER_SNAKE` for true constants, `camelCase` otherwise |
| a private member | a leading `_`                                                      | `#` or not exported                                     |
