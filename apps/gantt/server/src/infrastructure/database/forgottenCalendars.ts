// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The key and the secret address of a team's calendar taken out of the workspaces' tokens, which are sealed together
 * with the copy's key, so no migration can: the copy does it at each start, right after its migrations, and takes the
 * calendar out of the settings once more.
 *
 * @remarks
 * The release before may still write a key, or the calendar into the settings, while both serve an update, and an update
 * that does not start goes back to it: a start after that finds them again. This goes with the words that release reads (`keptWorkspace.ts`).
 *
 * @security the calendars of whoever connected one - nothing that opens them is kept once the copy has started
 */
import { sql, type Kysely, type SelectQueryBuilder } from 'kysely';
import { z } from 'zod';
import type { ErrorReporter } from '../../application/ports.ts';
import type { Sealer } from '../sealing.ts';
import { onceThere } from './away.ts';
import { SECRETS } from './keptWorkspace.ts';
import type { Database } from './schema.ts';
import { openedBy, sealedIn } from './sealedRow.ts';

/** What the tokens held of a calendar: the key of the account that connected it, and its secret address. */
const OF_CALENDAR = z.object({ calendarKey: z.string().default(''), timeOffAddress: z.string().default('') });

/** A workspace's tokens as they are sealed. */
interface Sealed {
  readonly id: string;
  readonly secrets: string;
}

/** A workspace's tokens as they are to be kept; null where none is left. */
interface Left {
  readonly id: string;
  readonly secrets: string | null;
}

/** The tokens sealed again without the calendar's; null when they hold nothing of one. */
function withoutCalendar(sealer: Sealer, { id, secrets }: Sealed): Left | null {
  const held: unknown = JSON.parse(openedBy(sealer, secrets));
  const { calendarKey, timeOffAddress } = OF_CALENDAR.parse(held);
  return calendarKey + timeOffAddress === '' ? null : { id, secrets: sealedIn(sealer, SECRETS.parse(held)) };
}

/** The workspaces that keep tokens, in one order, so that two servers starting together do not wait for each other. */
function keepingTokens(db: Kysely<Database>): SelectQueryBuilder<Database, 'workspaces', Sealed> {
  const kept = db.selectFrom('workspaces').select(['id', 'secrets']).where('secrets', 'is not', null).orderBy('id');
  return kept.$narrowType<Sealed>();
}

/** Take the calendar out of every workspace's settings that name one, as the migration did. */
async function settingsFreed(trx: Kysely<Database>): Promise<void> {
  await sql`UPDATE workspaces SET settings = jsonb_set(settings, '{timeOff}', '{"calendarId": ""}'::jsonb), updated_at = now()
    WHERE settings -> 'timeOff' IS DISTINCT FROM '{"calendarId": ""}'::jsonb`.execute(trx);
}

/** Write these tokens in place of the ones kept, each workspace marked as written anew. */
async function tokensWritten(trx: Kysely<Database>, left: readonly Left[]): Promise<void> {
  await sql`UPDATE workspaces SET secrets = kept.secrets, updated_at = now()
    FROM unnest(${left.map(({ id }) => id)}::uuid[], ${left.map(({ secrets }) => secrets)}::text[]) AS kept (id, secrets)
    WHERE workspaces.id = kept.id`.execute(trx);
}

/**
 * Take what opens a calendar out of every workspace's tokens and settings; how many held it in their tokens.
 *
 * @remarks
 * Only the rows that hold a calendar's key are held, from a second reading to the write, so a token saved meanwhile is
 * not lost and no other workspace waits; each is marked as written anew, so another server takes the workspace up
 * without the key. A row another server holds for too long is asked for again. Tokens that do not open are reported and
 * left.
 */
export function forgetCalendars(db: Kysely<Database>, sealer: Sealer, reporter: ErrorReporter): Promise<number> {
  const cleaned = (sealed: Sealed): readonly Left[] => {
    try {
      const left = withoutCalendar(sealer, sealed);
      return left === null ? [] : [left];
    } catch (error: unknown) {
      reporter.report(error, { action: "forget a calendar's key", workspace: sealed.id });
      return [];
    }
  };
  const forget = async (trx: Kysely<Database>): Promise<number> => {
    await settingsFreed(trx);
    const found = (await keepingTokens(trx).execute()).flatMap(cleaned).map(({ id }) => id);
    if (found.length === 0) return 0;
    const left = (await keepingTokens(trx).where('id', 'in', found).forNoKeyUpdate().execute()).flatMap(cleaned);
    await tokensWritten(trx, left);
    return left.length;
  };
  return onceThere(() => db.transaction().execute(forget));
}
