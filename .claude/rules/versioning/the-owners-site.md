---
paths:
  - 'apps/gantt/supabase/migrations/**'
  - 'deploy/**'
  - '.github/workflows/edge.yml'
  - '.github/workflows/release.yml'
---

# The owner's site takes each finished change the same day

- **No finished change waits for a release.** Pushed to `main` after a green gate, it is built by itself as
  `edge-<7 characters of the commit>` (`.github/workflows/edge.yml`, about two minutes); once
  `gh run list --workflow edge.yml --commit <whole commit>` says success, that image is deployed, never the moving `edge`.
  Of several commits pushed together it is of the last; a push of `Docs/` and `.claude/` alone builds none.
- **A release gathers them for everybody else**, once a week (`versioning/who-changes-a-version.md`).
- **What touches sign-in, rights, money or the database** is read before the push by a session that did not write it. The
  long check of every change comes after it is out (`tests/mutation.md`).
- **A change of the database goes alone**: an urgent fix is another update. Before it `bash scripts/quality.sh from-stable`
  is green on the commit the image is of (a copy of the last release goes to it and loses nothing), and the data is saved
  to a file (`agents/installed-copy.md`).
- **After each update** the site is asked from outside whether it answers as it should, its log is read for errors, and
  the new thing itself is seen on it, on a page loaded anew.
- **A bad update is not waited out.** With no change of the database in it the deployment before it is put back at once,
  and the fix comes after. With one, the earlier code does not fit the changed database: a fix goes forward, or the data
  comes back from the file saved before it.
- **The card** stays Done with the comment "On the owner's site since <day>, in no release yet", and is Released with the
  release that carries it (the skill `move-a-task`).
