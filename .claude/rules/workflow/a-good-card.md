---
paths:
  - 'apps/**'
  - 'packages/**'
---

# A card is useful alone, small enough for one release, and can be checked

Both sessions hold a card to INVEST as a whole and to SMART in its criteria. The skill `create-business-requirements`
writes it; where it starts: `design/what-stands-on-a-card.md`.

**The card (INVEST)**

- **Independent**: people can have it without waiting for another. A real wait is a link between the cards, not a sentence;
  two that can only come out together are one.
- **Negotiable**: it says what a person gets and why, not how it is built or drawn.
- **Valuable**: its title names what a person can do, or no longer loses. A technical card names what goes wrong without it.
- **Estimable**: nobody takes a card with a question open to the owner; the shape of the data is settled between the two
  sessions on the card, before the drawing (`design/ordered-drawn-built.md`). What nobody knows yet is a research card: its
  question, and what it ends with.
- **Small**: one design version and one release of the product, with 3 to 7 criteria. A bigger one is an epic, its stages
  each useful alone. A change expected over 150 files, the design's own not counted, or half an hour of mutation is cut
  before its writing begins: by card, then the server's half that shows nothing, then the page's; the database changes of
  one feature stay in one stage.
- **Testable**: one test for each criterion, which fails without it, on the side that `design/who-does-what.md` names.

**Each criterion (SMART)**

- **Specific**: who, on what event, and what Vikha then shows, keeps or refuses.
- **Measurable**: a number, a day, a state or the words seen; never "fast", "easy" or "a few". A limit set on the project
  names its starting value.
- **Achievable**: what it needs is there, seen in the code or in the docs of the service it reads.
- **Relevant**: it serves the card's own "Why"; else it is another card.
- **Time-bound**: how soon, where it matters ("the same day", "within an hour"). When a card is done is told by its place in
  the order; a date stands on it only when somebody was promised one.

A card is held to this when it is filed, and again when it leaves Backlog: what fails is mended before it is ordered or begun.
