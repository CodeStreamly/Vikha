// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The viewer's own notes on people, as the server keeps them for them alone.
 *
 * @remarks
 * GanttApp takes the notes once, when it is first drawn, so they are read before that. While they are not known it is
 * given no place for them: a note written over one nobody read would take its place.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/** The notes by the person each is on, with when each was last written. */
export type NotesByPerson = NonNullable<GanttAppProps['personNotes']>;

/** Where the viewer's notes are kept. */
export interface NotesStore {
  /** All of theirs; rejects when the server cannot be reached or refuses. */
  read(): Promise<NotesByPerson>;
  /** Keep this text as their note on the person, an empty one as none; rejects with the reason to show. */
  keep(person: string, text: string): Promise<void>;
}

/** What GanttApp is given of the notes. */
type NotesProps = Pick<GanttAppProps, 'personNotes' | 'onNoteSave'>;

/** The viewer's notes, as read when the page opened. */
export class OwnNotes {
  readonly #store: NotesStore;
  #read: NotesByPerson | null = null;

  /** Over this store; nothing is read yet. */
  constructor(store: NotesStore) {
    this.#store = store;
  }

  /** Read them for the page's first draw; a failure is reported. */
  async open(reporter: ErrorReporter): Promise<void> {
    this.#read = await orReported(() => this.#store.read(), reporter, { action: 'read the notes on people' });
  }

  /** The notes and their save; neither while they are not known. */
  props(): NotesProps {
    if (this.#read === null) return {};
    return { personNotes: this.#read, onNoteSave: (person, text) => this.#store.keep(person, text) };
  }
}
