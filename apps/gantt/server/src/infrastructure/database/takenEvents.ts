// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The events a workspace took in from its calendars, in the database: one row a calendar it read, and one row an event
 * for each person it is of, naming the time off it became.
 */
import { randomUUID } from 'node:crypto';
import { sql, type Transaction } from 'kysely';
import type { TakenEventsStore } from '../../application/ports.ts';
import type { MovedTimeOff } from '../../domain/keepingTimeOff.ts';
import type { TakenEvent, TakenIn } from '../../domain/takingIn.ts';
import { changing } from './changes.ts';
import { withinWorkspace, WorkspaceStore, type Db } from './queries.ts';
import type { Database } from './schema.ts';
import { stepRow, timeOffRow } from './timeOff.ts';

/** The key an event and its person are known by. */
function keyOf({ event, person }: TakenEvent): string {
  return JSON.stringify([event, person]);
}

/** An event taken in, the id of the time off it became, and that time off when it begins with the event. */
interface Placed extends TakenEvent {
  readonly id: string;
  readonly begun: MovedTimeOff | null;
}

/** The event with the id of its time off: the kept one's, or a new one. */
function placed({ event, person, off }: TakenIn): Placed {
  return typeof off === 'string'
    ? { event, person, id: off, begun: null }
    : { event, person, id: randomUUID(), begun: off };
}

/** The events of one workspace's calendars. */
export class DbTakenEvents extends WorkspaceStore implements TakenEventsStore {
  /** What was taken in from the calendar of this key; null when it was never read. */
  async taken(calendar: string): Promise<readonly TakenEvent[] | null> {
    const { db, scope } = this.in();
    const own = db.selectFrom('calendars').select('id').where('workspace_id', '=', scope);
    const read = await own.where('calendar_key', '=', calendar).executeTakeFirst();
    return read === undefined ? null : this.#events(db, read.id);
  }

  /**
   * Keep that the calendar was read and what was taken in from it now.
   *
   * @remarks
   * Two servers that read one calendar at once take turns on its row, and the second leaves out what the first took in.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  take(calendar: string, found: readonly TakenIn[]): Promise<void> {
    const kept = changing(this.in(), async (trx) => {
      const { id } = await trx
        .insertInto('calendars')
        .values({ calendar_key: calendar, workspace_id: this.scope })
        .onConflict((held) => held.columns(['workspace_id', 'calendar_key']).doUpdateSet({ updated_at: sql`now()` }))
        .returning('id')
        .executeTakeFirstOrThrow();
      const known = new Set((await this.#events(trx, id)).map(keyOf));
      await this.#write(trx, id, found.filter((one) => !known.has(keyOf(one))).map(placed));
    });
    return withinWorkspace(kept);
  }

  /** The events taken in from the calendar with this id. */
  #events(db: Db, calendarId: string): Promise<TakenEvent[]> {
    const own = db.selectFrom('calendar_events').select(['event', 'person']).where('workspace_id', '=', this.scope);
    return own.where('calendar_id', '=', calendarId).execute();
  }

  /** Write the time off that begins with its first step, then the events: one statement a table, however many. */
  async #write(trx: Transaction<Database>, calendarId: string, events: readonly Placed[]): Promise<void> {
    if (events.length === 0) return;
    const own = { workspace_id: this.scope };
    const begun = events.flatMap(({ id, begun: off }) => (off === null ? [] : [{ id, off }]));
    if (begun.length > 0) {
      const rows = begun.map(({ id, off }) => ({ ...timeOffRow(off), ...own, id }));
      await trx.insertInto('time_off').values(rows).execute();
      const steps = begun.map(({ id, off }) => ({ ...stepRow({ time_off_id: id, position: 0 }, off.step), ...own }));
      await trx.insertInto('time_off_log').values(steps).execute();
    }
    const taken = events.map(({ event, person, id }) => ({
      event,
      person,
      time_off_id: id,
      calendar_id: calendarId,
      ...own,
    }));
    await trx.insertInto('calendar_events').values(taken).execute();
  }
}
