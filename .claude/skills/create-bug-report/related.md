# Finding what is filed already, and linking it

Before a defect or a feature is filed, it is checked to be one, and Vikha's cards and GitHub's outside reports are
searched for the same thing and for its neighbours. Each command below runs alone in its call, from the repository's
root.

## Is it a defect

A defect is Vikha doing other than a rule, a decision (`.claude/rules/product/`), its docs or the code's own
TSDoc says. What the code says it does on purpose is not one: answer who reported it with the file that says so,
and file nothing. A report whose place cannot be found in the code is asked back of who made it (the place, the
steps) before anything is filed.

## Search

`Docs/Tasks/cards.json`, written by `.venv/bin/python scripts/checks/cards.py`, holds every card, open and finished,
one a line, with its title, labels and criteria but not its description. Search it at least three ways: the words a
person would use, the screen or tool it is on, and the file or the rule it touches. A search matches words, not
meaning, so a synonym is a new search. Read every card that might be it with `read_task`. Then the reports of outside
people:

```
gh issue list --repo CodeStreamly/Vikha --state all --limit 20 --search "<words> in:title,body"
```

Of a security hole the file holds the key, the status and the labels alone, so for a hole read each open card labelled
`Security` with `read_task`, and list the private drafts, which hold the older ones and those reported from outside:

```
.venv/bin/python scripts/checks/advisory_draft.py --list
```

## Decide

| What was found                                                          | What to do                                                                                |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| The same thing, open                                                    | No new card: `comment_task` with what is new (a second way to reach it, a version, a log) |
| The same thing, Done or Released, and it is back                        | A new card whose description starts `Regression of VH-<m>.`                               |
| The same thing, Canceled                                                | No new card: tell the owner it was declined and why, from its last comment                |
| An outside person's issue about it                                      | A new card with `Related: #<m> (reported there)`; its fix also says `Closes #<m>`         |
| A neighbour: the same screen, cause or rule, but another defect or wish | A new card, linked as below                                                               |
| Nothing                                                                 | A new card                                                                                |

Two cards found to be the same after both were filed: what the newer adds is copied to the older as a comment, then
the newer is set to Canceled, its comment `Duplicate of VH-<older>`.

## Link

| How they relate                               | The link                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| One cannot be done before the other           | `change_task` on the blocker: `blocks`, the whole list with this card added (`move-a-task`) |
| One is a part of a larger task (not the epic) | `Related: VH-<m> (a part of it)` under **Related issues**, and a comment on the larger one  |
| Same place or cause, done apart               | `Related: VH-<m> (<why, in a few words>)` there, and a comment on the other card            |

A key in a description shows nothing on the card it names, so the comment there is what makes the link seen from
either side. Every link set is named in the report to the owner.
