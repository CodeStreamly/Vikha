---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'deploy/**'
---

# The old way keeps working two weeks after the release that announces its end

A copy is never broken by an upgrade (`product/releases.md`), so a change that would be breaking
(`versioning/what-is-a-major-change.md`) is made in two steps instead:

1. **Add beside the old.** The new route, MCP tool, setting or column comes next to the old one; the old keeps
   working, a renamed setting is read under both names, data moves by itself in a migration, and a new setting has a
   default or is set on the page. The release notes say what goes and on which date, and the old route or tool says
   so in its description.
2. **Remove after two weeks.** The old one goes no sooner than 14 days after the release that announced it, in a
   commit marked breaking with its upgrade file.

Breaking at once, in one step, only to close a security hole and only with the owner's yes.
