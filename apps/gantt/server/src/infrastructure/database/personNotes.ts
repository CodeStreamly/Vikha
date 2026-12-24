// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The notes members keep on people, in the database: one row a note.
 *
 * @security a note - every query names its author; a change of one tells nobody who follows the workspace
 */
import { sql } from 'kysely';
import type { NotesStore, PersonNote } from '../../application/ports.ts';
import { minuteOf } from './connection.ts';
import { withinWorkspace, WorkspaceStore } from './queries.ts';

/** The notes of one workspace. */
export class DbNotes extends WorkspaceStore implements NotesStore {
  /** The notes this author keeps, by the person each is on. */
  async of(author: string): Promise<Readonly<Record<string, PersonNote>>> {
    const own = this.db.selectFrom('person_notes').where('workspace_id', '=', this.scope).where('author', '=', author);
    const rows = await own.select(['person', 'note', 'written_at']).orderBy('person').execute();
    return Object.fromEntries(rows.map((row) => [row.person, { text: row.note, at: minuteOf(row.written_at) }]));
  }

  /**
   * Keep this author's note on the person in place of the one before; null: none any more.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  async keep(author: string, person: string, note: PersonNote | null): Promise<void> {
    if (note === null) {
      const own = this.db.deleteFrom('person_notes').where('workspace_id', '=', this.scope);
      await own.where('author', '=', author).where('person', '=', person).execute();
      return;
    }
    const said = { note: note.text, written_at: note.at };
    const kept = this.db
      .insertInto('person_notes')
      .values({ workspace_id: this.scope, author, person, ...said })
      .onConflict((on) =>
        on.columns(['workspace_id', 'author', 'person']).doUpdateSet({ ...said, updated_at: sql<string>`now()` }),
      )
      .execute();
    await withinWorkspace(kept);
  }
}
