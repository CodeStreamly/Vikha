# A task ships in stages, one pull request per stage

- A task too big for one change is split into stages on its card before the work starts.
- One stage is one pull request that can be merged on its own; it reaches `main` as soon as the Mac's gate is green
  on it and it has no conflicts, without waiting for the owner, who reviews afterwards.
- The next stage starts from the latest `main`. A step is never added to a pull request that is already open.
- New work found on the way becomes a card of its own, not a step of the open pull request.
