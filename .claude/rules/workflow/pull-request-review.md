# Claude reviews a pull request only on the owner's yes

- A pull request is reviewed by Claude only when the owner says yes; an agent never starts a review. The agent asks
  him through AskUserQuestion, and on yes he types `/code-review ultra <PR#> --post` (what a review reads:
  `REVIEW.md`).
- On the Mac a pull request is opened in the sandbox only by the owner (`! gh pr create ...`). A cloud session opens
  its own (`agents/cloud-sessions.md`).
