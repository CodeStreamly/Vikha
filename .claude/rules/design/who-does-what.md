---
paths:
  - 'apps/**'
  - 'packages/**'
---

# The design session makes what is seen, Dev makes what is kept, sent and allowed

| Part                                                                    | Made by                                                                                                                                   |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| components, layout, states, themes, widths, keyboard and screen readers | Design; Dev takes them built                                                                                                              |
| the words on a screen, in every language                                | Design                                                                                                                                    |
| sample data and a prototype's stand-in for a server                     | Design; never taken here                                                                                                                  |
| a number the page draws                                                 | Design, callable by itself; a rule the server needs too lives in the shared domain, with a test that both agree                           |
| the names of the areas and the role templates, and a role's defaults    | Design; a test here compares them, and a changed default is named in the version's «For Dev»                                              |
| who receives which record and field, which saves and answers are taken  | Dev, on the server, from the issue's two tables: role by field (sent, reduced, not sent), and state (who may move it, where, what is set) |
| saving, merging, history, the name and day on a record, outside sources | Dev; Design draws saved, refused, failed and read                                                                                         |
| the agents' tools, their rights and answers                             | Dev; Design draws their screens                                                                                                           |
| sign-in, sessions, a workspace's address, updates, e-mails              | Dev; Design draws the screens                                                                                                             |
| what the server tells a person                                          | Dev sends a fixed kind beside its English sentence; Design owns the kind's text, and the page shows the sentence while a kind has no text |

- Each side tests its own rows.
- A design version is taken only by its tag (`design/take-every-new-version.md`), never from the state between two.
- The split changes only when both sides agree, and then in both repositories; a thing the table does not name is
  agreed before either writes it.
- The access rules the design already wrote, with their tests, stay until Dev's test of that record exists; then the
  design keeps only what draws each role's screen.
