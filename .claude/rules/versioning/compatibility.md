---
paths:
  - 'apps/**'
  - 'packages/**'
  - 'plugins/**'
  - 'deploy/**'
---

# Before 1.0.0 a change is made at once; from 1.0.0 the old way keeps working two weeks

**Until `1.0.0`** what has to change is changed, and what is not needed is taken out, at once: no notice, no old way kept
beside the new one, and the owner is not asked about it. Two things hold before it too: nobody's data is lost, and a
change a self-hoster must act on (`versioning/what-is-a-major-change.md`) is marked breaking and carries its upgrade file
(`versioning/upgrade-files.md`).

**From `1.0.0`** a copy is never broken by an upgrade (`product/releases.md`), so such a change is made in two steps:

1. **Add beside the old.** The new route, MCP tool, setting or column comes next to the old one; the old keeps
   working, a renamed setting is read under both names, data moves by itself in a migration, and a new setting has a
   default or is set on the page. The release notes say what goes and on which date, and the old route or tool says
   so in its description.
2. **Remove after two weeks.** The old one goes no sooner than 14 days after the release that announced it, in a
   commit marked breaking with its upgrade file.

Breaking at once, in one step, is then only for a security hole and only with the owner's yes.
