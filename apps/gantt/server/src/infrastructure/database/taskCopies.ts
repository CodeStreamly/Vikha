// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks a workspace pulled from its tracker, in the database (#235): a row a task, packed, and a row for the pulls.
 *
 * @remarks
 * A task is packed by gzip before it is sent, about seven times smaller: a hosted database counts both what it keeps
 * and what it sends. The tasks are written and read some hundreds at a time, so of a large company's only one piece is
 * held at once.
 *
 * A pull is judged by the workspace's settings as they are in the transaction that keeps it, with the workspace's row
 * held: a save of them made meanwhile either is seen or waits for the pull.
 */
import { PULL_FAILURES } from '@vikha/domain';
import { sql, type Kysely, type Transaction } from 'kysely';
import { z } from 'zod';
import type {
  NotKept,
  PullBrought,
  PullFound,
  PullKept,
  PullMade,
  PullTold,
  TaskCopies,
  Taking,
} from '../../application/taskCopyPorts.ts';
import { NO_WORKSPACE, RefusedError } from '../../domain/recording.ts';
import { isSameRead } from '../../domain/trackerRead.ts';
import { TRACKER } from './keptWorkspace.ts';
import { WorkspaceStore, type Db, type Scope } from './queries.ts';
import type { Database } from './schema.ts';
import { GZIP, packedOf, unpackedOf, type PackedTask, type Packing } from './taskPacking.ts';

/** The most tasks one statement writes or reads. */
const PIECE = 500;

/** Why a pull failed as kept; one a later release tells, which this one has no word for, is some other reason. */
const FAILURE = z.enum(PULL_FAILURES).nullable().catch('other');

/** The columns a pull is read from. */
interface PullRow {
  readonly pull: number;
  readonly as_of: string;
  readonly is_part: boolean;
  readonly failure: string | null;
}

/** The pull this row keeps. */
function pullIn({ pull, as_of: asOf, is_part: isPart, failure }: PullRow): PullKept {
  return { pull, asOf, isPart, failure: FAILURE.parse(failure) };
}

/** The tracker's tasks of one workspace. */
export class DbTaskCopies extends WorkspaceStore implements TaskCopies {
  readonly #packing: Packing;

  /** The tasks of this workspace, made smaller so. */
  constructor(db: Kysely<Database>, scope: Scope, packing: Packing = GZIP) {
    super(db, scope);
    this.#packing = packing;
  }

  /** The last pull kept, without what it left; null before the first. */
  async last(): Promise<PullKept | null> {
    const row = await this.db
      .selectFrom('tracker_pulls')
      .select(['pull', 'as_of', 'is_part', 'failure'])
      .where('workspace_id', '=', this.scope)
      .executeTakeFirst();
    return row === undefined ? null : pullIn(row);
  }

  /**
   * What the pulls after this one left, as of one moment; after 0, everything.
   *
   * @throws NoResultError when no pull was kept.
   */
  after<T>(pull: number, begin: (found: PullFound) => Taking<T>): Promise<T> {
    const reading = this.db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only');
    return reading.execute(async (trx) => {
      const taking = begin(await this.#found(trx));
      let last: string | undefined = '';
      while (last !== undefined) {
        const tasks = await this.#piece(trx, pull, last);
        taking.take(await unpackedOf(this.#packing, tasks));
        last = tasks[PIECE - 1]?.key;
      }
      return taking.done();
    });
  }

  /** Keep the pull as the next one, and tell its number; nothing of it is kept when it tells why not. */
  keep(pull: PullBrought): Promise<number | NotKept> {
    const { brought, bodyOf, keys } = pull;
    return this.db.transaction().execute(async (trx) => {
      if (!(await this.#isStillRead(trx, pull))) return 'elsewhere';
      const number = await this.#next(trx, pull);
      if (number === null) return 'behind';
      await sql`DELETE FROM tracker_tasks
        WHERE workspace_id = ${this.scope} AND task_key <> ALL(${keys}::text[])`.execute(trx);
      for (let from = 0; from < brought.length; from += PIECE) {
        await this.#write(trx, number, await packedOf(this.#packing, brought.slice(from, from + PIECE), bodyOf));
      }
      return number;
    });
  }

  /** Keep how a pull that left the tasks as they were went, unless it would not have been kept itself. */
  tell(pull: PullTold): Promise<void> {
    const { before, went } = pull;
    const told = 'failure' in went ? went : { as_of: went.asOf, is_part: went.isPart, failure: null };
    return this.db.transaction().execute(async (trx) => {
      if (!(await this.#isStillRead(trx, pull))) return;
      await trx
        .insertInto('tracker_pulls')
        .values({ workspace_id: this.scope, ...told })
        .onConflict((row) =>
          row
            .column('workspace_id')
            .doUpdateSet({ ...told, updated_at: sql`now()` })
            .where('tracker_pulls.pull', '=', before),
        )
        .execute();
    });
  }

  /**
   * Whether the workspace's settings still say what the pull was read for, and they stay so until this transaction ends.
   *
   * @throws RefusedError when there is no such workspace any more.
   */
  async #isStillRead(trx: Transaction<Database>, { readFor }: PullMade): Promise<boolean> {
    const { rows } = await sql<{ tracker: unknown }>`SELECT settings -> 'tracker' AS tracker FROM workspaces
      WHERE id = ${this.scope} FOR SHARE`.execute(trx);
    const [row] = rows;
    if (row === undefined) throw new RefusedError(NO_WORKSPACE);
    return isSameRead(readFor, TRACKER.parse(row.tracker));
  }

  /** The last pull with its state and the key of every task. */
  async #found(trx: Transaction<Database>): Promise<PullFound> {
    const row = await trx
      .selectFrom('tracker_pulls')
      .select(['pull', 'as_of', 'is_part', 'failure', 'state'])
      .where('workspace_id', '=', this.scope)
      .where('state', 'is not', null)
      .$narrowType<{ state: string }>()
      .executeTakeFirstOrThrow();
    const kept = trx.selectFrom('tracker_tasks').select('task_key').where('workspace_id', '=', this.scope);
    const keys = (await kept.orderBy('task_key').execute()).map(({ task_key: key }) => key);
    return { ...pullIn(row), state: row.state, keys };
  }

  /** The next tasks brought after this pull, from the one after this key on. */
  #piece(db: Db, pull: number, last: string): Promise<PackedTask[]> {
    return db
      .selectFrom('tracker_tasks')
      .select(['task_key as key', 'body'])
      .where('workspace_id', '=', this.scope)
      .where('pull', '>', pull)
      .where('task_key', '>', last)
      .orderBy('task_key')
      .limit(PIECE)
      .execute();
  }

  /** The number of the pull after the one this was made over, its state kept; null when the last one kept is another. */
  async #next(
    trx: Transaction<Database>,
    { before, state, asOf, isPart }: Omit<PullBrought, 'readFor'>,
  ): Promise<number | null> {
    const { rows } = await sql<{ pull: number }>`
      INSERT INTO tracker_pulls (workspace_id, pull, state, as_of, is_part)
        VALUES (${this.scope}, ${before + 1}, ${state}, ${asOf}, ${isPart})
      ON CONFLICT (workspace_id) DO UPDATE SET pull = EXCLUDED.pull, state = EXCLUDED.state, as_of = EXCLUDED.as_of,
          is_part = EXCLUDED.is_part, failure = NULL, updated_at = now()
        WHERE tracker_pulls.pull = ${before}
      RETURNING pull`.execute(trx);
    return rows[0]?.pull ?? null;
  }

  /** Write these tasks as this pull brought them. */
  async #write(trx: Transaction<Database>, pull: number, tasks: readonly PackedTask[]): Promise<void> {
    const [keys, bodies] = [tasks.map(({ key }) => key), tasks.map(({ body }) => body)];
    await sql`INSERT INTO tracker_tasks (workspace_id, task_key, pull, body)
      SELECT ${this.scope}, brought.key, ${pull}, brought.body
        FROM unnest(${keys}::text[], ${bodies}::bytea[]) AS brought (key, body)
      ON CONFLICT (workspace_id, task_key)
        DO UPDATE SET pull = EXCLUDED.pull, body = EXCLUDED.body, updated_at = now()`.execute(trx);
  }
}
