// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The events a workspace took in from its calendars, in the database: one row a calendar it read, and one row an event
 * for each person it is of, naming the time off it became.
 */
import { randomUUID } from 'node:crypto';
import { sql, type RawBuilder, type SqlBool, type Transaction } from 'kysely';
import type { CalendarReadAt, CalendarTaken, TakenEventsStore } from '../../application/ports.ts';
import type { MovedTimeOff } from '../../domain/keepingTimeOff.ts';
import type { LinkedEvent, TakenEvent, TakenIn } from '../../domain/takingIn.ts';
import { tellChanged } from './changes.ts';
import { minuteOf } from './connection.ts';
import { WorkspaceStore, type Db } from './queries.ts';
import type { Database } from './schema.ts';
import { stepRow, timeOffRow } from './timeOff.ts';
import { holdKept } from './workspaceRow.ts';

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

/** The moment this many seconds since the epoch, as the database keeps it. */
function momentAt(seconds: number): RawBuilder<string> {
  return sql<string>`to_timestamp(${seconds})`;
}

/** A calendar's row beside an event taken in from it; each is null when nothing was. */
type EventBeside = { readonly [Key in keyof LinkedEvent]: LinkedEvent[Key] | null };

/** The event beside the calendar in this row, in a list of its own; an empty one when there is none. */
function linkedEvent({ event, person, off }: EventBeside): LinkedEvent[] {
  return event === null || person === null || off === null ? [] : [{ event, person, off }];
}

/** The events of one workspace's calendars. */
export class DbTakenEvents extends WorkspaceStore implements TakenEventsStore {
  /**
   * What was taken in from the calendar of this key; null when it was never read.
   *
   * @remarks
   * One statement, so the events are those of that reading: a later one, taken in by another server, is in both or in
   * neither (PostgreSQL 17, Read Committed).
   */
  async taken(calendar: string): Promise<CalendarTaken | null> {
    const rows = await this.db
      .selectFrom('calendars')
      .leftJoin('calendar_events as taken', (on) =>
        on.onRef('taken.calendar_id', '=', 'calendars.id').on('taken.workspace_id', '=', this.scope),
      )
      .select(['read_at', 'taken.event', 'taken.person', 'taken.time_off_id as off'])
      .select(sql<number | null>`extract(epoch from read_moment)::float8`.as('moment'))
      .where('calendars.workspace_id', '=', this.scope)
      .where('calendar_key', '=', calendar)
      .execute();
    const [read] = rows;
    if (read === undefined) return null;
    const at = read.read_at === null ? null : minuteOf(read.read_at);
    return { at, moment: read.moment, events: rows.flatMap(linkedEvent) };
  }

  /**
   * Keep that the calendar was read then and what was taken in from it; nothing when a later reading was kept already.
   *
   * @remarks
   * Two servers that read one calendar at once take turns on its row, and the second leaves out what the first took in.
   * Whoever follows the workspace is told only of what was taken in: a reading that found nothing new changes no page.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  take(calendar: string, found: readonly TakenIn[], when: CalendarReadAt): Promise<void> {
    const { db, scope } = this.in();
    return db.transaction().execute(async (trx) => {
      await holdKept({ db: trx, scope });
      const id = await this.#read(trx, calendar, when);
      if (id === null) return;
      const known = new Set((await this.#events(trx, id)).map(keyOf));
      const fresh = found.filter((one) => !known.has(keyOf(one)));
      if (fresh.length === 0) return;
      await this.#write(trx, id, fresh.map(placed));
      await tellChanged({ db: trx, scope });
    });
  }

  /**
   * Keep that the calendar was read then; the id of its row, held until the transaction ends, or null when a later
   * reading was kept already.
   */
  async #read(trx: Transaction<Database>, calendar: string, { at, moment }: CalendarReadAt): Promise<string | null> {
    const read = { read_at: at, read_moment: momentAt(moment) };
    const isNewer = sql<SqlBool>`calendars.read_moment is null or calendars.read_moment <= ${momentAt(moment)}`;
    const row = await trx
      .insertInto('calendars')
      .values({ calendar_key: calendar, workspace_id: this.scope, ...read })
      .onConflict((held) => {
        const again = held.columns(['workspace_id', 'calendar_key']).doUpdateSet({ ...read, updated_at: sql`now()` });
        return again.where(isNewer);
      })
      .returning('id')
      .executeTakeFirst();
    return row?.id ?? null;
  }

  /** The events taken in from the calendar with this id. */
  #events(db: Db, calendarId: string): Promise<LinkedEvent[]> {
    const own = db.selectFrom('calendar_events').where('workspace_id', '=', this.scope);
    return own.where('calendar_id', '=', calendarId).select(['event', 'person', 'time_off_id as off']).execute();
  }

  /** Write the time off that begins with its first step, then the events: one statement a table, however many. */
  async #write(trx: Transaction<Database>, calendarId: string, events: readonly Placed[]): Promise<void> {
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
