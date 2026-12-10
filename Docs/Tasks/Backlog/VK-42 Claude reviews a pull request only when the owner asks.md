---
id: VK-42
created: 2026-12-10
needs: []
milestone: Foundation
design: none
---

# Claude reviews a pull request only when the owner asks

**Why.** The owner's plan comes with monthly credits worth spending on Claude reviewing a pull request, but not on
every one. The owner's plan is Ultra, and the review it offers is `/code-review ultra <PR#>` in Claude Code: a cloud
review of a GitHub pull request that the person starts, with `--post` to put the findings on the pull request
(code.claude.com/docs/en/ultrareview). Claude in GitHub Actions is the other route (code.claude.com/docs/en/github-actions).

**What.**

- First read: the video transcript in `Docs/Sources/code-review-video-transcript.md` (git-ignored; the video is
  https://www.youtube.com/watch?v=ghg9q7ptPtg, whose code-review screens are looked at frame by frame),
  https://claude.com/product/code-review, the ultrareview and GitHub Actions pages. Written into this file before
  any code: which of the two spends the plan's monthly credits and what one review costs.
- Nothing reviews by itself. When an agent opens a pull request (`gh pr create`), a hook reminds it to ask the owner
  through AskUserQuestion whether to have Claude review it; on yes the owner types `/code-review ultra <PR#> --post`
  (an agent cannot start it), or, if the Actions route is chosen, the agent comments the trigger on the pull request.
- `REVIEW.md` in the repository tells the review what matters here (the gates, the rules in `.claude/rules/`).
- The rule in `.claude/rules/workflow.md`, the hook in `Docs/Quality.md` → Hooks.

**Done when.** A pull request opened by an agent brings the question to the owner; a yes brings a review onto the
pull request; a no leaves the pull request unreviewed and spends nothing.
