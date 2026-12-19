# Finding what is filed already, and linking it

Before a defect or a feature is filed, it is checked to be one, and the board is searched for the same thing and
for its neighbours. Each `gh` command runs alone in its call, from the repository's root.

## Is it a defect

A defect is Vikha doing other than a rule, a decision (`.claude/rules/product/`), its docs or the code's own
TSDoc says. What the code says it does on purpose is not one: answer who reported it with the file that says so,
and file nothing. A report whose place cannot be found in the code is asked back of who made it (the place, the
steps) before anything is filed.

## Search

The task copy (`Docs/Tasks/`) holds titles only, so search GitHub, all issues open and closed, at least three ways:
the words a person would use, the screen or tool it is on, and the file or the rule it touches. GitHub's search
matches words, not meaning, so a synonym is a new search.

```
gh issue list --repo CodeStreamly/Vikha --state all --limit 20 --search "<words> in:title,body"
```

Read every hit that might be it (`gh issue view <n> --repo CodeStreamly/Vikha`). A security hole not fixed yet
is in no public issue's words, so for a hole also list the private drafts and read their summaries, alone in its
call:

```
.venv/bin/python scripts/checks/advisory_draft.py --list
```

## Decide

| What was found                                                          | What to do                                                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The same thing, open                                                    | No new issue: a comment on it with what is new (a second way to reach it, a version, a log) |
| The same thing, closed as done, and it is back                          | A new issue whose body starts `Regression of #<m>.`                                         |
| The same thing, closed as not planned                                   | No new issue: tell the owner it was declined and why, from its last comment                 |
| A neighbour: the same screen, cause or rule, but another defect or wish | A new issue, linked as below                                                                |
| Nothing                                                                 | A new issue                                                                                 |

Two issues found to be the same after both were filed: what the newer adds is copied to the older as a comment,
then the newer is closed as its duplicate:

```
gh issue close <newer> --repo CodeStreamly/Vikha --duplicate-of <older>
```

## Link

| How they relate                               | The link                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------- |
| One cannot be done before the other           | `gh issue edit <n> --repo CodeStreamly/Vikha --add-blocked-by <m>`                |
| One is a part of a larger task (not the epic) | `gh issue edit <larger> --repo CodeStreamly/Vikha --add-sub-issue <n>`            |
| Same place or cause, done apart               | the line `Related: #<m> (<why, in a few words>)` in the body's **Related issues** |

A body's `#<m>` shows on both issues' timelines, so the link is seen from either side. Every link set is named in
the report to the owner.
