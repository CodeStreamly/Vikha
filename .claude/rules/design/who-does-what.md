---
paths:
  - 'apps/**'
  - 'packages/**'
---

# The design session makes what is seen, Dev makes what is kept, sent and allowed

This table lives here only; the design repository points to it. It changes only when both sides agree, and a thing it
does not name is agreed before either writes it.

| What                                                                    | Whose                                    | The other side                                                                                                             |
| ----------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| components, layout, states, themes, widths, keyboard and screen readers | Design                                   | Dev takes them built, never draws them again                                                                               |
| the words on a screen, in every language                                | Design                                   | Dev takes them                                                                                                             |
| sample data and a prototype's stand-in for a server                     | Design                                   | Dev never takes them                                                                                                       |
| a number the page draws (load, problems, forecasts)                     | Design, in a function callable by itself | a rule the server needs too lives in the shared domain, with a test that both agree                                        |
| the kinds of data a role ticks, the ready roles and what each opens     | Design                                   | Dev's test compares them; a changed default is named in the version's «For Dev», since it changes rights in running copies |
| who receives which record and field, which saves and answers are taken  | Dev, on the server                       | Design gives the issue's two tables; its own copy only draws each role's screen in the prototype                           |
| saving, merging, history, the name and day on a record                  | Dev                                      | Design draws the saved, the refused and the failed state                                                                   |
| reading a tracker and every other outside source                        | Dev                                      | Design draws what was read and what failed                                                                                 |
| sign-in, sessions, a workspace's address, updates, e-mails              | Dev                                      | Design draws each of their screens, with its refused and failed states                                                     |
| the agents' tools, their rights and answers                             | Dev                                      | Design draws the screens that show agents and their access                                                                 |
| what the server tells a person                                          | Design, the text in each language        | Dev sends a fixed kind beside its English sentence; the page shows the sentence while a kind has no text                   |

- An issue stands in the view of whoever acts next; each version sorts those it touches (`take-design-version`).
- A new record is handed over in its issue: the criteria, a table of role by field (sent, reduced to what, not sent)
  and, for answers, a table of the state now, who may move it, the states allowed and what the server sets itself; an
  example only where the words read two ways, no server function and no test of one.
- Each side tests its own rows, nobody the other's: a test of the page asserts what Dev passed (names, figures,
  kinds, which control is there), never a whole sentence of the design's.
- Design works on mock data: a screen is drawn from the sample, a role's screen from what the sample gives that role.
  Design writes no new access rule as code and reviews none for security: the issue's two tables say the rule, Dev
  builds and tests it. The prototype's stand-in takes on no new rule either: it puts a save into the sample and
  answers with the state a lever names (saved, refused with its kind, failed, empty, loading).
- The access rules Design already wrote, with their tests, and what the stand-in decides today stay until Dev's test
  of that record exists. Dev says so in a comment on the record's issue («Dev's test: `<path>`»); the rule then leaves
  with the design's next version, by the owner's word, and Design keeps only what draws the role's screen.
- A part that takes a kind and the server's sentence shows its own words for a kind it knows and the sentence only for
  a kind it has no words for, never both; what happened on the way to the page has a property of its own.
