// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The services the server makes over a copy in memory that holds no workspace yet, beside a database that holds nothing
 * and answers nothing: it tells only which workspace each reading of it was for.
 */
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type LogEvent,
} from 'kysely';
import { CalendarConnecting } from '../src/application/calendarConnecting.ts';
import type { Database } from '../src/infrastructure/database/schema.ts';
import type { Services } from '../src/interface/services.ts';
import { servicesOf } from '../src/served.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';
import { MemoryFeed } from './changing.ts';
import { openCopy, type MemoryCopy } from './copying.ts';
import { MemoryEnteredNames } from './naming.ts';
import { folder, KeptReports, services } from './serving.ts';
import { openSettingUp, type SettingUp } from './signInClients.ts';

/** A database that holds nothing and tells of each query. */
export function openDatabase(log: (event: LogEvent) => void): Kysely<Database> {
  const dialect = {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db: Kysely<unknown>) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  };
  return new Kysely<Database>({ dialect, log });
}

/** The copy, its services, the workspace each reading of the database was for, and the copy's sign-in being set up. */
interface ServedEmpty {
  readonly memory: MemoryCopy;
  readonly served: Services;
  /** The services made anew over the copy as it is now. */
  readonly again: () => Services;
  readonly read: unknown[];
  readonly signing: SettingUp;
}

/** The services of a copy that holds no workspace, as the server makes them. */
export async function serveEmpty(): Promise<ServedEmpty> {
  const [memory, signing, reporter] = [await openCopy(), await openSettingUp(), new KeptReports()];
  const read: unknown[] = [];
  const { version, build, rates, updates, names, moment, signInSetup } = await services(folder(), reporter);
  const around = {
    env: {},
    db: openDatabase((event) => read.push(event.query.parameters.at(-1))),
    wide: { version, build, rates, updates, reporter, names, moment, signInSetup },
    named: {
      names: new MemoryEnteredNames(),
      belongs: () => Promise.resolve(false),
      isShut: () => Promise.resolve(false),
      holdsNone: () => Promise.resolve(true),
      claim: () => Promise.resolve(),
    },
    feed: new MemoryFeed(),
    own: signing.own,
    connecting: new CalendarConnecting({ secrets: new CountingSecrets(), moment: new StoppedMoment(), reporter }),
  };
  const again = (): Services => servicesOf(around, memory.copy);
  return { memory, served: again(), again, read, signing };
}
