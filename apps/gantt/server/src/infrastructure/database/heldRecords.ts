// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a server read of a workspace's records, held so that a later reading asks the database only for those that
 * differ from it.
 *
 * @remarks
 * A database sends what it is asked for whole each time, and a hosted one is paid for, or limited, by what it sends;
 * what is sent to it is not. So a server tells it what it holds, by a digest a record, and hears back of the others alone.
 *
 * The digest is of the versions PostgreSQL keeps of the record's own row and of every row it owns, each by its place and
 * the transaction that wrote it (`ctid`, `xmin`): no way to write one can forget to tell, a removal either, and rows
 * a transaction has not finished, or undid, are not seen. The digests are read before the rows, so a row written
 * between the two differs again at the next reading: it is read once more, never missed.
 */
import { sql } from 'kysely';
import type { In } from './queries.ts';
import type { Database } from './schema.ts';

/** A table of records, and the tables of the rows each owns with the column that names its record. */
interface Records {
  readonly own: keyof Database;
  readonly owned: readonly (readonly [table: keyof Database, record: string])[];
}

/** What is held of a record: the digest its rows had, and the record itself, null when its rows make none. */
interface Held<T> {
  readonly version: string;
  readonly record: T | null;
}

/** The digests of the records that are new or other than held, by their ids; null for one that is gone. */
async function differing(
  { db, scope }: In,
  { own, owned }: Records,
  held: ReadonlyMap<string, Held<unknown>>,
): Promise<ReadonlyMap<string, string | null>> {
  const parts = [[own, 'id'] as const, ...owned].map(([table, record]) => {
    const part = sql`concat_ws(' ', ${table}::text, ctid, xmin)`;
    return sql`SELECT ${sql.ref(record)}::text AS record, ${part} AS part FROM ${sql.table(table)}
      WHERE workspace_id = ${scope}`;
  });
  const [ids, versions] = [[...held.keys()], [...held.values()].map(({ version }) => version)];
  const { rows } = await sql<{ id: string; version: string | null }>`WITH kept AS (
      SELECT record, md5(string_agg(part, ',' ORDER BY part COLLATE "C")) AS version
      FROM (${sql.join(parts, sql` UNION ALL `)}) AS parts GROUP BY record)
    SELECT coalesce(kept.record, held.record) AS id, kept.version
    FROM kept FULL JOIN unnest(${ids}::text[], ${versions}::text[]) AS held (record, version) ON held.record = kept.record
    WHERE kept.version IS DISTINCT FROM held.version`.execute(db);
  return new Map(rows.map(({ id, version }) => [id, version]));
}

/** What reads the records with these ids from the database, by their ids. */
type Reading<T> = (ids: readonly string[]) => Promise<ReadonlyMap<string, T>>;

/** The records of one workspace as one server holds them. */
export class HeldRecords<T> {
  readonly #of: Records;
  #held: ReadonlyMap<string, Held<T>> = new Map();

  /** Records of these tables; none is read yet. */
  constructor(of: Records) {
    this.#of = of;
  }

  /**
   * Every record as it is now, by its id; `read` is asked for the records with these ids, when some differ.
   *
   * @remarks
   * Two readings at once each answer with what they compared, never with what the other left meanwhile: a plan is drawn
   * of the answer and is not drawn again before the next save. The one that ends last is what is held; what an older one
   * left differs at the next reading.
   */
  async now(at: In, read: Reading<T>): Promise<ReadonlyMap<string, T>> {
    const compared = this.#held;
    const versions = await differing(at, this.#of, compared);
    const held = new Map([...compared].filter(([id]) => !versions.has(id)));
    const other = [...versions].flatMap(([id, version]) => (version === null ? [] : [[id, version] as const]));
    const found = other.length === 0 ? new Map<string, T>() : await read(other.map(([id]) => id));
    for (const [id, version] of other) held.set(id, { version, record: found.get(id) ?? null });
    this.#held = held;
    return new Map([...held].flatMap(([id, { record }]) => (record === null ? [] : [[id, record]])));
  }
}
