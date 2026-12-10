---
id: VK-42
created: 2026-12-10
needs: []
milestone: Foundation
design: none
---

# Claude reviews a pull request only when the owner asks

**Why.** The owner's plan comes with monthly credits worth spending on Claude's Code Review, but not on every pull
request. Code Review can run once per pull request, on every push, or only on request (`@claude review`); a request
needs write access to the repository and is billed to the account (code.claude.com: code-review-setup,
code-review-pull-requests, code-review-costs).

**What.**

- First read: the video transcript in `Docs/Sources/code-review-video-transcript.md` (git-ignored; the video is
  https://www.youtube.com/watch?v=ghg9q7ptPtg, whose code-review screens are looked at frame by frame),
  https://claude.com/product/code-review and the Code Review pages of the Claude Code docs. What applies to a plan
  that is not Team or Enterprise, and what it costs, is written into this file before any code.
- The repository's **Review runs** is **Manual**: set by the owner on the Claude admin page, the one step only he can
  do.
- When an agent opens a pull request (`gh pr create`), a hook reminds it to ask the owner through AskUserQuestion
  whether to request Claude's review; on yes the agent comments `@claude review` on the pull request itself.
- `REVIEW.md` in the repository tells the review what matters here (the gates, the rules in `.claude/rules/`).
- The rule in `.claude/rules/workflow.md`, the hook in `Docs/Quality.md` → Hooks.

**Done when.** A pull request opened by an agent brings the question to the owner; a yes puts `@claude review` on
the pull request and a review arrives; a no leaves the pull request unreviewed and spends nothing.
