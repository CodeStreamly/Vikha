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

- Each side tests its own rows, nobody the other's: a test of the page asserts what Dev passed (names, figures,
  kinds, which control is there), never a whole sentence of the design's.
- A design version is taken only by its tag (`design/take-every-new-version.md`), never from the state between two.
- The split changes only when both sides agree, and then in both repositories; a thing the table does not name is
  agreed before either writes it.
- Design works on mock data: a screen is drawn from the sample, a role's screen from what the sample gives that role.
  Design writes no new access rule as code and reviews none for security: the issue's two tables say the rule, Dev
  builds and tests it. The prototype's stand-in takes on no new rule either: it puts a save into the sample and
  answers with the state a lever names (saved, refused with its kind, failed, empty, loading).
- The access rules Design already wrote, with their tests, and what the stand-in decides today stay until Dev's test
  of that record exists. Dev says so in a comment on the record's issue («Dev's test: `<path>`»); the rule then leaves
  with the design's next version, by the owner's word, and Design keeps only what draws the role's screen.
- A part that takes a kind and the server's sentence shows its own words for a kind it knows and the sentence only for
  a kind it has no words for, never both; what happened on the way to the page has a property of its own.
