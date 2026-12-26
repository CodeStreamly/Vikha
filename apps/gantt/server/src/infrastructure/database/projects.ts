// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects a workspace knows in the database: one row per project, with its sources, its code and the names it had,
 * and one row per change people made to those.
 */
import { sql } from 'kysely';
import { z } from 'zod';
import type { Opened, ProjectsStore } from '../../application/ports.ts';
import type { ChangedProject } from '../../domain/changingProjects.ts';
import { unchangedSince } from '../../domain/conflict.ts';
import type { KnownProject, ProjectStep } from '../../domain/projects.ts';
import { changing } from './changes.ts';
import { openedToMaker } from './makerAccess.ts';
import { withinWorkspace, WorkspaceStore, type In } from './queries.ts';
import { entryOf, entryRow } from './rows.ts';

/** The names a project had, as kept. */
const FORMER = z.array(z.object({ name: z.string(), until: z.iso.date().nullable() }));

/** A row as read, with the project's code. */
const ROW = z.object({
  id: z.string(),
  name: z.string(),
  sources: z.array(z.object({ id: z.string(), name: z.string() })),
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
    .select(['project', 'at', 'by_person', 'action', 'summary', 'comment', 'naming_before'])
    .where('workspace_id', '=', scope)
    .orderBy('project')
    .orderBy('position')
    .execute();
  return rows.map((row) => {
    const before = BEFORE.parse(row.naming_before);
    return [row.project, { ...entryOf(row, ACTIONS), ...(before === null ? {} : { before }) }];
  });
}

/** The workspace's projects, in the order they were made, each with its history. */
async function known(at: In): Promise<KnownProject[]> {
  const rows = await at.db
    .selectFrom('projects')
    .select(['project as id', 'name', 'sources', 'former_names as formerNames', 'code', 'first_day', 'deadline'])
    .where('workspace_id', '=', at.scope)
    .orderBy('created_at')
    .orderBy('project')
    .execute();
  const steps = await lines(at);
  return rows.map(({ code, first_day: start, deadline, ...row }) => {
    const log = steps.flatMap(([project, step]) => (project === row.id ? [step] : []));
    const own = start === null ? {} : { own: { start, deadline } };
    return { ...ROW.parse(row), ...(code === null ? {} : { code }), ...own, ...(log.length === 0 ? {} : { log }) };
  });
}

/**
 * Every project of the workspace, held until the transaction ends.
 *
 * @remarks
 * Two writes of one workspace's projects take turns on a transaction-level advisory lock on the projects and the
 * workspace, so the second starts from what the first kept, and no two projects take one name at once.
 */
async function heldInTurn(at: In): Promise<KnownProject[]> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('projects'), hashtext((${at.scope})::text))`.execute(at.db);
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
    .values({ ...entryRow(entry), ...place, ...(before && { naming_before: JSON.stringify(before) }) })
    .execute();
  return { ...project, log: [...log, step] };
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

/** The projects of one workspace. */
export class DbProjects extends WorkspaceStore implements ProjectsStore {
  /** Every one, in the order they were made. */
  all(): Promise<KnownProject[]> {
    return known(this.in());
  }

  /** Keep what `learn` makes of those kept, the changed ones in one statement; returns them all. */
  keep(learn: (kept: readonly KnownProject[]) => readonly KnownProject[]): Promise<readonly KnownProject[]> {
    return changing(this.in(), async (trx) => {
      const kept = await heldInTurn(this.in(trx));
      const learned = learn(kept);
      await writeProjects(
        this.in(trx),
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
  change({ id, seen }: Opened, change: (kept: readonly KnownProject[]) => ChangedProject): Promise<KnownProject> {
    const written = changing(this.in(), async (trx) => {
      const kept = await heldInTurn(this.in(trx));
      unchangedSince(kept.find((project) => project.id === id)?.log ?? [], seen, 'project');
      return writeChanged(this.in(trx), kept, change(kept));
    });
    return withinWorkspace(written);
  }

  /**
   * Keep the project `make` makes, with the first line of its history, and open it to its maker (null: to nobody).
   *
   * @remarks
   * The maker's row is taken last, after the projects' turn and the rows of the project.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  add(make: (kept: readonly KnownProject[]) => ChangedProject, maker: string | null): Promise<KnownProject> {
    const written = changing(this.in(), async (trx) => {
      const kept = await heldInTurn(this.in(trx));
      const made = await writeChanged(this.in(trx), kept, make(kept));
      if (maker !== null) await openedToMaker(this.in(trx), maker, made);
      return made;
    });
    return withinWorkspace(written);
  }
}
