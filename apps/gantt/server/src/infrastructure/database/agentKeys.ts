// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Each workspace's agent key in the database: its SHA-256, who set it and when, one row a workspace. */
import { sql, type RawBuilder } from 'kysely';
import type { AgentKeys, HistoryLine, KeptAgentKey, KeySet, KeyUnchanged } from '../../application/agentKeyPorts.ts';
import { changing } from './changes.ts';
import { WorkspaceStore } from './queries.ts';
import { keepLine } from './workspaceLog.ts';
import { holdWorkspace } from './workspaceRow.ts';

/** The mark of the key kept: when its row was written, to the microsecond, which changes with the key alone. */
const MARK = sql<string>`to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** A mark as the database writes it; no other text is a key's, and some a query cannot carry. */
const MARKED = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/u;

/** The key's row as it may be told. */
const KEPT = sql<KeptAgentKey>`issued_by AS by,
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at, ${MARK} AS mark`;

/**
 * The agent key of one workspace in the database: one row, replaced by the next key's.
 *
 * @remarks
 * A change names the key it is done over in its own statement, which PostgreSQL reads again against the row as another
 * change left it, so of two at once one finds its key and the other none (READ COMMITTED).
 */
export class DbAgentKeys extends WorkspaceStore implements AgentKeys {
  /** The kept one; null while there is none. */
  async digest(): Promise<string | null> {
    const { rows } = await sql<{ digest: string }>`SELECT digest FROM agent_key
      WHERE workspace_id = ${this.scope}`.execute(this.db);
    return rows[0]?.digest ?? null;
  }

  /** Who set the key kept, when, and its mark; null while there is none. */
  async kept(): Promise<KeptAgentKey | null> {
    const { rows } = await sql<KeptAgentKey>`SELECT ${KEPT} FROM agent_key
      WHERE workspace_id = ${this.scope}`.execute(this.db);
    return rows[0] ?? null;
  }

  /** Keep the first key's, unless one is kept. */
  add(digest: string, { by, line }: KeySet): Promise<KeptAgentKey | KeyUnchanged> {
    const added = sql<KeptAgentKey>`INSERT INTO agent_key (id, digest, issued_by, workspace_id)
      VALUES (1, ${digest}, ${by}, ${this.scope}) ON CONFLICT (workspace_id, id) DO NOTHING RETURNING ${KEPT}`;
    return this.#changed(added, line);
  }

  /** Keep the next key's in place of the one with this mark. */
  replace(digest: string, { by, line }: KeySet, seen: string): Promise<KeptAgentKey | KeyUnchanged> {
    const replaced = sql<KeptAgentKey>`UPDATE agent_key SET digest = ${digest}, issued_by = ${by}, updated_at = now()
      WHERE ${this.#marked(seen)} RETURNING ${KEPT}`;
    return this.#changed(replaced, line);
  }

  /** Keep the key with this mark no more. */
  async drop(line: HistoryLine, seen: string): Promise<KeyUnchanged | null> {
    const removed = sql<{ digest: string }>`DELETE FROM agent_key WHERE ${this.#marked(seen)} RETURNING digest`;
    const dropped = await this.#changed(removed, line);
    return typeof dropped === 'string' ? dropped : null;
  }

  /** The workspace's row, while it keeps the key with this mark. */
  #marked(seen: string): RawBuilder<unknown> {
    return sql`workspace_id = ${this.scope} AND ${MARK} = ${MARKED.test(seen) ? seen : null}`;
  }

  /** The row the statement changed, its line kept with it; why it changed none, and then no line is kept. */
  #changed<Row>(statement: RawBuilder<Row>, line: HistoryLine): Promise<Row | KeyUnchanged> {
    return changing({ db: this.db, scope: this.scope }, async (trx) => {
      if (!(await holdWorkspace(this.in(trx)))) return 'gone';
      const [row] = (await statement.execute(trx)).rows;
      if (row === undefined) return 'changed';
      await keepLine(this.in(trx), line);
      return row;
    });
  }
}
