// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The time off a workspace keeps, in the database: one row each as it stands now, and one row a step of its history. */
import {
  TIME_OFF_ACTIONS,
  type KeptTimeOff,
  type LogEntry,
  type TimeOffAction,
  type TimeOffLineKind,
} from '@vikha/domain';
import { sql, type Insertable, type RawBuilder, type Selectable } from 'kysely';
import type { Opened, TimeOffStore } from '../../application/ports.ts';
import { ConflictError, unchangedSince } from '../../domain/conflict.ts';
import { byKeys } from '../../domain/days.ts';
import type { MovedTimeOff, TimeOffStep } from '../../domain/keepingTimeOff.ts';
import { without } from '../../domain/recording.ts';
import { changing } from './changes.ts';
import { HeldRecords } from './heldRecords.ts';
import { withinWorkspace, WorkspaceStore, type In } from './queries.ts';
import { authoredOf, authoredRow, linesBy } from './rows.ts';
import type { Database } from './schema.ts';

/** One time off's history. */
type Log = KeptTimeOff['log'];

/** Time off as its row holds it, with its history. */
function timeOffOf(row: Selectable<Database['time_off']>, log: Log): KeptTimeOff {
  const { id, person, first_day: from, last_day: to, kind, note, state, reason } = row;
  const hours = row.hours === null ? null : Number(row.hours);
  const { asked_on: asked, decided_by: by, source } = row;
  return { id, person, from, to, hours, kind, note, state, reason, asked, by, source, log };
}

/** The columns of time off as a change leaves it. */
export function timeOffRow({ off }: MovedTimeOff): Omit<Insertable<Database['time_off']>, 'workspace_id'> {
  const { person, from, to, hours, kind, note, state, reason, asked, by, source } = off;
  const days = { first_day: from, last_day: to, hours };
  return { person, ...days, kind, note, state, reason, asked_on: asked, decided_by: by, source };
}

/** The line with what the team's calendar did in it, when it was the calendar's. */
function lineWith(entry: LogEntry<TimeOffAction>, kind: TimeOffLineKind | null): Log[number] {
  return kind === null ? entry : { ...entry, kind };
}

/** Only the rows of the time off with these ids, named by this column. */
const ofThese = (column: 'id' | 'time_off_id', ids: readonly string[]): RawBuilder<boolean> =>
  sql<boolean>`${sql.ref(column)} = ANY(${[...ids]}::uuid[])`;

/** The columns of a line of a history that are read. */
const OF_LINE = ['time_off_id', 'at', 'by_person', 'agent', 'action', 'summary', 'comment', 'kind'] as const;

/** The histories of the time off with these ids, each in order, by its id. */
async function logs({ db, scope }: In, ids: readonly string[]): Promise<ReadonlyMap<string, Log>> {
  const rows = await db
    .selectFrom('time_off_log')
    .select(OF_LINE)
    .where('workspace_id', '=', scope)
    .where(ofThese('time_off_id', ids))
    .orderBy('position')
    .execute();
  const lineOf = (row: (typeof rows)[number]): Log[number] => lineWith(authoredOf(row, TIME_OFF_ACTIONS), row.kind);
  return linesBy(rows, (row) => row.time_off_id, lineOf);
}

/** The time off with these ids as it is kept now, each with its history, by its id. */
async function keptWith(at: In, ids: readonly string[]): Promise<ReadonlyMap<string, KeptTimeOff>> {
  const rows = at.db.selectFrom('time_off').selectAll().where('workspace_id', '=', at.scope).where(ofThese('id', ids));
  const [kept, byId] = await Promise.all([rows.execute(), logs(at, ids)]);
  return new Map(kept.map((row) => [row.id, timeOffOf(row, byId.get(row.id) ?? [])]));
}

/** Where a step goes: the time off's id and the place in its history. */
interface Place {
  readonly time_off_id: string;
  readonly position: number;
}

/** The columns of a step at this place of a time off's history. */
export function stepRow(place: Place, step: TimeOffStep): Omit<Insertable<Database['time_off_log']>, 'workspace_id'> {
  const { before, kind = null, ...entry } = step;
  return { ...authoredRow(entry), ...place, terms_before: before === undefined ? null : JSON.stringify(before), kind };
}

/** Add the step at this place of the time off's history; returns it as the plan shows it, without what was before. */
async function writeStep({ db, scope }: In, place: Place, step: TimeOffStep): Promise<Log[number]> {
  await db
    .insertInto('time_off_log')
    .values({ ...stepRow(place, step), workspace_id: scope })
    .execute();
  return without(step, ['before']);
}

/** The time off of one workspace. */
export class DbTimeOff extends WorkspaceStore implements TimeOffStore {
  /** The time off this server holds, each with its history. */
  readonly #held = new HeldRecords<KeptTimeOff>({ own: 'time_off', owned: [['time_off_log', 'time_off_id']] });

  /** All of it, whatever it came to, by its first day and person; only what differs from what is held is read. */
  async all(): Promise<readonly KeptTimeOff[]> {
    const at = this.in();
    const kept = await this.#held.now(at, (ids) => keptWith(at, ids));
    return [...kept.values()].sort(byKeys(({ from, person, id }) => [from, person, id]));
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
      const log = [...(await logs(at, [id])).values()].flat();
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
