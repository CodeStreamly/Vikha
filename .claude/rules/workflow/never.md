# Never: secrets, real names, deleted data or Jira writes

- Secrets, tokens, money records, payments files or database dumps in git.
- A company's, client's or person's real name in code, tests, docs or commit messages.
- Deleting data: the database is the owner's; migrations only add or move, with a way back.
- Deleting or moving, without the owner's yes, a file outside the repository or one git does not track: the shell
  guard asks him and names each target. A `.git` folder, the repository or a folder that holds it, a delete that
  takes a guard, an owner's file or a `.env`, and a target the guard cannot read (`rm "$f"`, `xargs rm`, git's
  pathspec magic `:/x`) are refused even with a yes. The usual way is still a move into
  `_to_delete/`, which he empties by hand.
- Writing to Jira unless the workspace's «both ways» setting is on and the use case is a board move.
