// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects a workspace knows in the database: one row per project, with its sources, its code and the names it had,
 * and one row per change people made to those.
 *
 * @remarks
 * The code of a project kept in Vikha is the key of its tasks, so a save of one holds the workspace's tasks too, always
 * after its projects.
 */
import { sql } from 'kysely';
import { z } from 'zod';
import type { Opened, ProjectsStore, ProjectWriting } from '../../application/ports.ts';
import type { PickedBeside, ProjectPicking } from '../../application/projectPorts.ts';
import type { ChangedProject } from '../../domain/changingProjects.ts';
import { unchangedSince } from '../../domain/conflict.ts';
import { projectKey, type StartHeld } from '../../domain/projectKeys.ts';
import type { KnownProject, ProjectStep } from '../../domain/projects.ts';
import { changing } from './changes.ts';
import { openedToMaker } from './makerAccess.ts';
import { WorkspaceStore, type In } from './queries.ts';
import { authoredOf, authoredRow } from './rows.ts';
import { holdTasks, numberBy, startsTaken, tasksNumbered } from './taskNumbers.ts';
import { readToo, trackerHeld } from './trackerRead.ts';
import { changingKept, holdWorkspace } from './workspaceRow.ts';

/** The names a project had, as kept. */
const FORMER = z.array(z.object({ name: z.string(), until: z.iso.date().nullable() }));

/** A row as read, with the project's code. */
const ROW = z.object({
  id: z.string(),
  name: z.string(),
  sources: z.array(z.object({ id: z.string(), name: z.string(), key: z.string().exactOptional() })),
  formerNames: FORMER,
});

/** What a project was before a change, as its line keeps it, an own one's days with it; null on the line that made it. */
const BEFORE = z
  .object({
    ...{ name: z.string(), code: z.string().nullable(), formerNames: FORMER },
    ...{ start: z.iso.date().exactOptional(), deadline: z.iso.date().nullable().exactOptional() },
  })
  .nullable();

/** The actions of a project's history. */
const ACTIONS = ['project.add', 'project.edit', 'project.restore'] as const;

/** Every line of the workspace's projects' histories, each with its project, in order. */
async function lines({ db, scope }: In): Promise<(readonly [string, ProjectStep])[]> {
  const rows = await db
    .selectFrom('project_log')
    .select(['project', 'at', 'by_person', 'agent', 'action', 'summary', 'comment', 'naming_before'])
    .where('workspace_id', '=', scope)
    .orderBy('project')
    .orderBy('position')
    .execute();
  return rows.map((row) => {
    const before = BEFORE.parse(row.naming_before);
    return [row.project, { ...authoredOf(row, ACTIONS), ...(before === null ? {} : { before }) }];
  });
}

/** The workspace's projects, in the order they were made, each with its history, which is read first (`ownersWithLog`). */
async function known(at: In): Promise<KnownProject[]> {
  const steps = await lines(at);
  const rows = await at.db
    .selectFrom('projects')
    .select(['project as id', 'name', 'sources', 'former_names as formerNames', 'code', 'first_day', 'deadline'])
    .where('workspace_id', '=', at.scope)
    .orderBy('created_at')
    .orderBy('project')
    .execute();
  return rows.map(({ code, first_day: start, deadline, ...row }) => {
    const log = steps.flatMap(([project, step]) => (project === row.id ? [step] : []));
    const own = start === null ? {} : { own: { start, deadline } };
    return { ...ROW.parse(row), ...(code === null ? {} : { code }), ...own, ...(log.length === 0 ? {} : { log }) };
  });
}

/**
 * Hold the workspace's projects until this transaction ends, once every write of them before it is over.
 *
 * @remarks
 * Two writes of one workspace's projects take turns on a transaction-level advisory lock on the projects and the
 * workspace, so the second starts from what the first kept, and no two projects take one name at once.
 */
export async function holdProjects({ db, scope }: In): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('projects'), hashtext((${scope})::text))`.execute(db);
}

/** Every project of the workspace, held until the transaction ends. */
async function heldInTurn(at: In): Promise<KnownProject[]> {
  await holdProjects(at);
  return known(at);
}

/** Insert or replace the rows of these projects, in one statement; none for none. */
async function writeProjects({ db, scope }: In, projects: readonly KnownProject[]): Promise<void> {
  if (projects.length === 0) return;
  const rows = projects.map(({ id, name, sources, formerNames, code, own }) => ({
    ...{ workspace_id: scope, project: id, name, code: code ?? null },
    ...{ is_own: own !== undefined, first_day: own?.start ?? null, deadline: own?.deadline ?? null },
    ...{ sources: JSON.stringify(sources), former_names: JSON.stringify(formerNames) },
  }));
  await db
    .insertInto('projects')
    .values(rows)
    .onConflict((on) =>
      on.columns(['workspace_id', 'project']).doUpdateSet((row) => ({
        name: row.ref('excluded.name'),
        code: row.ref('excluded.code'),
        first_day: row.ref('excluded.first_day'),
        deadline: row.ref('excluded.deadline'),
        sources: row.ref('excluded.sources'),
        former_names: row.ref('excluded.former_names'),
        updated_at: sql<string>`now()`,
      })),
    )
    .execute();
}

/** Write the project changed among those kept, and the line at the end of its history; returns it with that line. */
async function writeChanged(
  at: In,
  kept: readonly KnownProject[],
  { project, step }: ChangedProject,
): Promise<KnownProject> {
  const log = kept.find(({ id }) => id === project.id)?.log ?? [];
  await writeProjects(at, [project]);
  const { before, ...entry } = step;
  const place = { workspace_id: at.scope, project: project.id, position: log.length };
  await at.db
    .insertInto('project_log')
    .values({ ...authoredRow(entry), ...place, ...(before && { naming_before: JSON.stringify(before) }) })
    .execute();
  return { ...project, log: [...log, step] };
}

/** Write the project as `write` makes it of those kept, and number its tasks by the key it newly has, if it has one. */
async function writeKeyed(at: In, kept: readonly KnownProject[], write: ProjectWriting): Promise<KnownProject> {
  await holdTasks(at);
  const changed = write(kept, await startsTaken(at));
  const { project } = changed;
  const written = await writeChanged(at, kept, changed);
  const [before, key] = [kept.find(({ id }) => id === project.id), projectKey(project)];
  if (key === null || (before !== undefined && projectKey(before) === key)) return written;
  await numberBy(at, key, await tasksNumbered(at, project.id));
  return written;
}

/** Inside a transaction, write the project as `naming` makes it of those kept, with its line; nothing for null. */
export async function writeNaming(
  at: In,
  naming: (kept: readonly KnownProject[]) => ChangedProject | null,
): Promise<void> {
  const kept = await heldInTurn(at);
  const changed = naming(kept);
  if (changed !== null) await writeChanged(at, kept, changed);
}

/** Make a project of those kept, its maker's row taken last, after the projects' turn and the rows of the project. */
async function writeMade(at: In, make: ProjectWriting, maker: string | null): Promise<KnownProject> {
  const made = await writeKeyed(at, await heldInTurn(at), make);
  if (maker !== null) await openedToMaker(at, maker, made);
  return made;
}

/** The projects of one workspace. */
export class DbProjects extends WorkspaceStore implements ProjectsStore {
  /** Every one, in the order they were made. */
  all(): Promise<KnownProject[]> {
    return known(this.in());
  }

  /** Keep what `learn` makes of those kept, the changed ones in one statement; returns them all. */
  keep(learn: (kept: readonly KnownProject[]) => readonly KnownProject[]): Promise<readonly KnownProject[]> {
    return changing(this.in(), async (trx) => {
      const at = this.in(trx);
      await holdWorkspace(at);
      const kept = await heldInTurn(at);
      const learned = learn(kept);
      await writeProjects(
        at,
        learned.filter((project) => !kept.includes(project)),
      );
      return learned;
    });
  }

  /**
   * Keep the project as `change` makes it, with the line at the end of its history.
   *
   * @throws ConflictError when its history grew since it was opened; RefusedError in a copy that holds no workspace.
   */
  change(
    { id, seen }: Opened,
    change: (known: readonly KnownProject[], starts: readonly StartHeld[]) => ChangedProject,
  ): Promise<KnownProject> {
    return changingKept(this.in(), async (trx) => {
      const kept = await heldInTurn(this.in(trx));
      unchangedSince(kept.find((project) => project.id === id)?.log ?? [], seen, 'project');
      return writeKeyed(this.in(trx), kept, change);
    });
  }

  /**
   * Keep the project `make` makes, with the first line of its history, and open it to its maker (null: to nobody).
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  add(
    make: (known: readonly KnownProject[], starts: readonly StartHeld[]) => ChangedProject,
    maker: string | null,
  ): Promise<KnownProject> {
    return changingKept(this.in(), (trx) => writeMade(this.in(trx), make, maker));
  }

  /**
   * Keep the project `make` makes of the tracker's as `add` does, and the tracker's key among those the workspace reads.
   *
   * @remarks
   * The workspace's row is taken first of all, so of two picks at once the second starts from what the first kept.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  pick(make: ProjectPicking, beside: PickedBeside): Promise<KnownProject> {
    return changing(this.in(), async (trx) => {
      const at = this.in(trx);
      const tracker = await trackerHeld(at);
      const made = await writeMade(at, (known, starts) => make(known, starts, tracker.projects), beside.maker);
      await readToo(at, tracker, beside);
      return made;
    });
  }
}
