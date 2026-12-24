// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoints of the viewer's own notes (`apps/gantt/server/src/interface/cards.ts`) as the page's NotesStore. */
import type { NotesByPerson, NotesStore } from '../application/notes.ts';
import { answered, holds, jsonRequest, readRequest, type Fetch } from './serverAnswer.ts';

/** What reading answers: the notes, or why they were refused. */
interface Read {
  notes: NotesByPerson;
  error?: string;
}

/** What a save answers: the note as kept, null for one emptied, or why it was refused. */
interface Kept {
  note: NotesByPerson[string] | null;
  error?: string;
}

/** The notes over HTTP. */
export function httpNotes(fetchFn: Fetch<'GET' | 'PUT'>): NotesStore {
  return {
    read: async () => {
      const reply = await fetchFn('/api/notes', readRequest('GET'));
      return (await answered(reply, holds<Read>('notes'))).notes;
    },
    keep: async (person, text) => {
      await answered(await fetchFn('/api/notes', jsonRequest('PUT', { person, text })), holds<Kept>('note'));
    },
  };
}
