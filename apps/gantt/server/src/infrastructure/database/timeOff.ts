// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The time off a workspace keeps, in the database: one row each as it stands now, and one row a step of its history. */
import { TIME_OFF_ACTIONS, type KeptTimeOff } from '@vikha/domain';
import { sql, type Insertable, type Selectable } from 'kysely';
import type { Opened, TimeOffStore } from '../../application/ports.ts';
import { ConflictError, unchangedSince } from '../../domain/conflict.ts';
import type { MovedTimeOff, TimeOffStep } from '../../domain/keepingTimeOff.ts';
import { changing } from './changes.ts';
import { withinWorkspace, WorkspaceStore, type In } from './queries.ts';
import { entryOf, entryRow } from './rows.ts';
import type { Database } from './schema.ts';

/** One time off's history. */
type Log = KeptTimeOff['log'];

/** Time off as its row holds it, with its history. */
function timeOffOf(row: Selectable<Database['time_off']>, log: Log): KeptTimeOff {
  const { id, person, first_day: from, last_day: to, kind, note, state, reason } = row;
  const hours = row.hours === null ? null : Number(row.hours);
  return { id, person, from, to, hours, kind, note, state, reason, asked: row.asked_on, by: row.decided_by, log };
}

/** The columns of time off as a change leaves it. */
function timeOffRow({ off }: MovedTimeOff): Omit<Insertable<Database['time_off']>, 'workspace_id'> {
  const { person, from, to, hours, kind, note, state, reason, asked, by } = off;
  return { person, first_day: from, last_day: to, hours, kind, note, state, reason, asked_on: asked, decided_by: by };
}

/** The histories of the workspace's time off (of the one with this id when it is given), each in order, by its id. */
async function logs({ db, scope }: In, id: string | null = null): Promise<ReadonlyMap<string, Log>> {
  const rows = await db
    .selectFrom('time_off_log')
    .select(['time_off_id', 'at', 'by_person', 'action', 'summary', 'comment'])
    .where('workspace_id', '=', scope)
    .$if(id !== null, (query) => query.where('time_off_id', '=', id))
    .orderBy('time_off_id')
    .orderBy('position')
    .execute();
  const byId = new Map<string, Log>();
  for (const row of rows) {
    const log = byId.get(row.time_off_id) ?? [];
    byId.set(row.time_off_id, [...log, entryOf(row, TIME_OFF_ACTIONS)]);
  }
  return byId;
}

/** Where a step goes: the time off's id and the place in its history. */
interface Place {
  readonly time_off_id: string;
  readonly position: number;
}

/** Add the step at this place of the time off's history; returns it as the plan shows it, without what was before. */
async function writeStep({ db, scope }: In, place: Place, step: TimeOffStep): Promise<Log[number]> {
  const { before, ...entry } = step;
  const terms = before === undefined ? null : JSON.stringify(before);
  await db
    .insertInto('time_off_log')
    .values({ ...entryRow(entry), ...place, workspace_id: scope, terms_before: terms })
    .execute();
  return entry;
}

/** The time off of one workspace. */
export class DbTimeOff extends WorkspaceStore implements TimeOffStore {
  /** All of it, whatever it came to, by its first day and person. */
  async all(): Promise<readonly KeptTimeOff[]> {
    const at = this.in();
    const rows = at.db
      .selectFrom('time_off')
      .selectAll()
      .where('workspace_id', '=', at.scope)
      .orderBy('first_day')
      .orderBy('person')
      .orderBy('id')
      .execute();
    const [kept, byId] = await Promise.all([rows, logs(at)]);
    return kept.map((row) => timeOffOf(row, byId.get(row.id) ?? []));
  }

  /**
   * Keep time off that begins, with the first line of its history; returns it with the id it is given.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  add(begun: MovedTimeOff): Promise<KeptTimeOff> {
    const added = changing(this.in(), async (trx) => {
      const row = await trx
        .insertInto('time_off')
        .values({ ...timeOffRow(begun), workspace_id: this.scope })
        .returningAll()
        .executeTakeFirstOrThrow();
      const line = await writeStep(this.in(trx), { time_off_id: row.id, position: 0 }, begun.step);
      return timeOffOf(row, [line]);
    });
    return withinWorkspace(added);
  }

  /**
   * Keep the time off as `move` makes it of the one kept now, its row held until the transaction ends.
   *
   * @throws ConflictError when its history grew since it was opened, or it went with the example meanwhile.
   */
  move({ id, seen }: Opened, move: (held: KeptTimeOff) => MovedTimeOff): Promise<KeptTimeOff> {
    return changing(this.in(), async (trx) => {
      const at = this.in(trx);
      const own = trx.selectFrom('time_off').selectAll().where('id', '=', id).where('workspace_id', '=', at.scope);
      const row = await own.forUpdate().executeTakeFirst();
      if (row === undefined) throw new ConflictError('This time off is kept no more. Reload the page.');
      const log = (await logs(at, id)).get(id) ?? [];
      unchangedSince(log, seen, 'time off');
      const moved = move(timeOffOf(row, log));
      const written = trx
        .updateTable('time_off')
        .set({ ...timeOffRow(moved), updated_at: sql<string>`now()` })
        .where('id', '=', id)
        .where('workspace_id', '=', at.scope);
      const now = await written.returningAll().executeTakeFirstOrThrow();
      const line = await writeStep(at, { time_off_id: id, position: log.length }, moved.step);
      return timeOffOf(now, [...log, line]);
    });
  }
}
