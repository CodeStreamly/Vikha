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

**What was found** (the video transcript; code.claude.com: ultrareview, feature-availability, github-actions,
code-review-customize):

- The managed Code Review (the video's service, `@claude review` on a pull request) is on Team and Enterprise plans
  only; the owner's plan is Ultra, so it is not a route.
- `/code-review ultra <PR#>` is on Ultra: three free runs per account, once (they do not refresh); then about $5 to
  $25 a review, billed as usage credits, not the plan's included usage; usage credits must be on. A run counts once
  its cloud session starts. `--post` puts the findings on the pull request as one comment from the owner's GitHub
  account. Chosen.
- Claude in GitHub Actions bills an Anthropic API key, not the plan: not chosen.
- `claude ultrareview <PR#> --post` can start a review from a script; here only the owner starts one, so no credits
  are spent without his yes.
- The docs say the managed Code Review reads `REVIEW.md` from the base branch; for ultrareview they do not say. It
  reads `CLAUDE.md` as project context, and `REVIEW.md` points to the rules there.

**Done when.** A pull request opened by an agent brings the question to the owner; a yes brings a review onto the
pull request; a no leaves the pull request unreviewed and spends nothing.
