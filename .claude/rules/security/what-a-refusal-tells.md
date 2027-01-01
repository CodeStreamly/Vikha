---
paths:
  - 'apps/*/server/src/interface/**'
---

# A refusal tells the caller nothing they may not know

| Who asks, and for what                                                                                                                    | The answer                                                                                                                                         | What it never tells                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| nobody signed in, for anything that needs a person                                                                                        | 401 that asks to sign in, before the record is looked for                                                                                          | whether the record, the workspace's people or the person asked about are there      |
| a person or an agent, for a record they may not know of: of another workspace, or of a project, a person or a kind of data closed to them | the very answer of a record that is not there, in status, words and fields: 404, or what the form says of one there is not where the body names it | that it is there: no status, sentence, field or number of its own                   |
| a person or an agent, for a record they see and may not change                                                                            | 403, or a tool's error, with the reason in words, and a fixed `kind` where the page has words of its own; nothing is kept                          | what is closed to them in the record or stands behind it                            |
| anybody signed in, for an address or a name: is it free, is it taken                                                                      | that it cannot be had: 409 or 422 with the `field` or the `kind`, or `{"ok": false}`                                                               | why, where there are several reasons; who holds it, unless the caller sees that one |

- **What they see is asked before what they may do.** A right to change asked first answers 403 of a record they may not
  know of, and so tells that it is there.
- **A record named beside the one saved** (the task over a task, the payment of a procurement, the project it moves to)
  is refused by the same rows.
- **An address is no secret**: whether a workspace has one is told to anybody who opens it (`interface/places.ts`), and
  nothing more of that workspace to one who is not in it.
- **Whoever holds a secret link** is told why it opens nothing (used, withdrawn, run out), since the secret names them
  (`security/invitations.md`).
- **Nothing to hide**: where every reader of a record may know it exists, its card says so, and the third row alone
  holds.
- **The test** asks for the hidden record and for one there is not, and compares the two answers whole, on the page and by
  a tool (`test/interface/hiddenRecords.test.ts`). It is the refusal's own test
  (`security/sign-in-and-rights-are-proved.md`).
- The card says both halves before the code: how Vikha refuses, and what is not told (the skill
  `create-business-requirements`). What of it is drawn as one state: `design/when-the-design-lacks-something.md`.
