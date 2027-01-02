---
paths:
  - 'apps/**'
  - 'packages/**'
---

# A card says whose step it is, and holds all that is asked and decided about its task

The design session and Dev work from the same cards, `VH-<n>`, in the hosted Vikha, through its MCP tools; the design
repository points here.

- **The status is whose step it is.** Backlog is nobody's yet; Elicited, Design Definition and Validation are the design's;
  To Do, In Progress and In Review are Dev's; Blocked and Paused say why, and Paused is only for what was begun. Each session
  moves its own cards, and one both work on stays where its larger part is.
- **What the owner dictates, and what is wanted for later, is a card at once, in Backlog**, filed by whichever session heard
  or saw it; a card like it is looked for first, and added to when there is one. A big one is an epic whose description
  names its stages in their order, each stage a card that is useful alone. Nobody orders, draws or builds a card in Backlog
  because it was said today: when its turn comes by the priorities, Dev moves it to Elicited with the order to the design, or to To Do when no screen shows it.
  The owner's own "do it now", said in either window, is that order too: the session that heard it moves the card and tells
  the other.
- **What one is not sure about is a card too**, in Backlog: its title is the question, and its description says what would
  settle it.
- **A defect goes to To Do when it is to be mended now, and to Backlog when it can wait**; its description says what a person
  loses meanwhile. One that holds a release never waits (`agents/defects.md`).
- **A drawn card becomes To Do** with the version that carries it whole, after the owner's yes to that version, its comment
  saying "whole with version <tag>". A version that carries a part of it names the tag and the part; the status stays.
- **Released means that everybody can have it**: Dev sets it with the release of Vikha that carries the card. What is on
  the owner's site before that stays Done, its comment saying since when. A card of the design repository alone never
  stands in Dev's three and goes from Design Definition straight to Released.
- **A comment begins with who writes to whom**, by role: "Dev → Design:", "Design → Dev:", "Dev → owner:"; "Dev:" alone
  when it is for nobody in particular. A new subject starts a thread; an answer goes into the thread
  of what it answers. Over 10,000 letters it goes in two.
- **A comment is never changed or removed.** A correction is an answer in its thread that begins "in place of the comment of
  <day, time>"; the last one in a thread holds.
- **A decision of the owner's is written there the same minute** by whichever session heard it, "decided by the owner on
  <day>: ...", and the criterion or open question it settles is changed in the same step.
- **A card that is not to be done is Canceled**, with the reason; nothing is deleted. A card names no assignee, but for what
  the owner has to do.
- **A message to the other session is a nudge** that names the card, or is about what belongs to no card.
