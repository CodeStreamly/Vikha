# Three bug reports done well

Two plain defects, filed whole, and a security hole, filed privately first. The keys they name are invented.

- [A wrong result seen in a live check](#a-wrong-result-seen-in-a-live-check)
- [A wrong result a test found](#a-wrong-result-a-test-found)
- [A security hole not fixed yet](#a-security-hole-not-fixed-yet-an-invented-one)

## A wrong result seen in a live check

Title: `Refresh names the tracker «Jira» whatever the workspace's source is`

### Version

`main` at 0ff835d5

### What happened

The plan's toolbar writes «Jira» beside Refresh for every workspace, the demo's invented tracker too.

### What should happen

Refresh names the workspace's own task source, or none: the core names no service
(`.claude/rules/product/what-vikha-is.md`).

### Steps to reproduce

1. Open the demo workspace.
2. Look beside Refresh: «Jira» is written there.

### Where Vikha runs

Locally for development

### Where in Vikha

The plan's toolbar; `apps/gantt/web/src/presentation/ganttPage.ts:91`

### Severity

inconvenience

### How it was found

a live check

### Related issues

Related: VH-1268 (what Refresh says for a workspace with no tracker)

## A wrong result a test found

Title: `A save that leaves the tracker as shown is refused as a move to another one`

### Version

`main` at b1b3ef99

### What happened

A save that leaves the tracker's address exactly as the copy's environment sets it is refused as if it moved the
tracker, when the address kept in the database differs from the environment's.

### What should happen

An address the environment sets is the one the copy runs on; a save that asks for it moves nothing and is kept
(`apps/gantt/server/src/domain/workspaceChange.ts`, the environment wins).

### Steps to reproduce

1. Set `ATLASSIAN_SITE` in the copy's environment to another address than the one kept, a token being kept too.
2. Save the workspace's settings as the window shows them, no token typed.
3. The save is refused with 422: a new tracker address takes its token typed again.

### Where Vikha runs

Locally for development

### Where in Vikha

`PUT /api/workspace`; `apps/gantt/server/src/domain/workspaceChange.ts` (`movesTheToken`)

### Severity

wrong result

### How it was found

a test

### Related issues

Related: VH-1316 (when a token has to be typed again)

## A security hole not fixed yet (an invented one)

The card, title `A receipt's file is served to anyone who has its address`, under `Epic: Security`, label `Security`
alone, description:

```markdown
### Version

`main` at 1a2b3c4

### What happened

`GET /api/receipts/<id>/file` answers without asking who calls, so a person of another workspace, or nobody signed
in, who learns the address reads the receipt.

### What should happen

The file is served only to a person who may see its payment (`.claude/rules/security/`).

### Steps to reproduce

1. Sign in to workspace Acme and copy a receipt file's address.
2. Sign out, or sign in to workspace Lumen Works, and open the address.
3. The file is served.

### Where Vikha runs

Locally for development

### Where in Vikha

`GET /api/receipts/<id>/file`

### Severity

critical: anyone from outside

### How it was found

the security review

### Related issues

None found
```

The code: no mark. The hole is fixed next, and nothing outside Vikha tells of it before its release; then the owner is
asked whether to publish an advisory.
