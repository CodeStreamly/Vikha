// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving all of the copy's data to a file the copy's owner keeps where they choose (#260).
 *
 * @remarks
 * The place is asked for first, at the press itself, as a browser opens its window only then; the server makes the file
 * after. A file cut short on its way is never left as if it were whole, and the server is told that the data was saved
 * only once the file is whole in its place.
 */
import type { BackupResult, GanttAppProps } from '../../../design-system/index.d.ts';
import { wallTimeOf } from '../domain/wallClock.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';
import { reported } from './reporting.ts';

/** What the server tells of a file of all the data. */
export interface BackupTold extends Omit<BackupResult, 'file'> {
  /** Its length. */
  readonly bytes: number;
}

/** A file of all the data on its way from the server. */
export interface BackupSent {
  readonly told: BackupTold;
  readonly content: ReadableStream<Uint8Array>;
}

/** The copy's data at the server. */
export interface BackupSource {
  /** When it was last saved, null in it before the first time; null for one who may not save it. */
  last(): Promise<{ readonly at: string | null } | null>;
  /** A new file of it; rejects with the reason to show. */
  make(): Promise<BackupSent>;
  /** Tell it that the person has the file of this moment. */
  kept(at: string): Promise<void>;
}

/** Where a person chose to keep a file. */
export interface FilePlace {
  /** The file's name there. */
  readonly file: string;
  /** Keep this in it, whole or not at all. */
  save(content: ReadableStream<Uint8Array>): Promise<void>;
  /** Leave nothing there: no file came. */
  leave(): Promise<void>;
}

/** The person's own places for files. */
export interface FilePlaces {
  /** The place they choose for a file, this name offered; null when they choose none. */
  choose(name: string): Promise<FilePlace | null>;
}

/** What saving the data goes through. */
interface Saving {
  readonly source: BackupSource;
  readonly places: FilePlaces;
  /** Now, and the time zone the file is named in. */
  readonly now: () => { readonly at: Date; readonly zone: string };
  /** That it was called off, in the viewer's language. */
  readonly calledOff: () => string;
  readonly reporter: ErrorReporter;
}

/** The content as it comes, failing at its end when it is not this long. */
function whole({ told, content }: BackupSent): ReadableStream<Uint8Array> {
  let came = 0;
  const counting = new TransformStream<Uint8Array, Uint8Array>({
    transform: (piece, controller) => {
      came += piece.byteLength;
      controller.enqueue(piece);
    },
    flush: () => {
      if (came === told.bytes) return;
      throw new Error(`only ${String(came)} of ${String(told.bytes)} bytes came: try again`);
    },
  });
  return content.pipeThrough(counting);
}

/** The copy's data as GanttApp saves it. */
export class BackupKeeper {
  readonly #saving: Saving;
  #last: { readonly at: string | null } | null = null;

  /** Over these; nothing is read yet. */
  constructor(saving: Saving) {
    this.#saving = saving;
  }

  /** Read when the data was last saved, for the page's first draw; a failure is reported, and nothing is offered. */
  async open(): Promise<void> {
    const { source, reporter } = this.#saving;
    this.#last = await orReported(() => source.last(), reporter, { action: 'read when the data was last saved' });
  }

  /** When it was last saved and saving it now; neither for one who may not, or while it is not known. */
  props(): Pick<GanttAppProps, 'backupAt' | 'onBackup'> {
    if (this.#last === null) return {};
    return { backupAt: this.#last.at, onBackup: () => this.save() };
  }

  /** Save the data where the person chooses, and say what was saved; rejects with the reason to show. */
  async save(): Promise<BackupResult> {
    const { places, now, calledOff, reporter } = this.#saving;
    const { at, zone } = now();
    const moment = wallTimeOf(at.toISOString(), zone).replace('T', '-').replaceAll(':', '');
    const place = await places.choose(`vikha-${moment}.dump`);
    if (place === null) throw new Error(calledOff());
    return await reported(reporter, 'save all of the data', () => this.#kept(place));
  }

  /**
   * The file kept in its place, and its moment told to the server and shown as the last one.
   *
   * @remarks
   * A server that could not be told is only reported: the person has the file all the same.
   */
  async #kept(place: FilePlace): Promise<BackupResult> {
    const { source, reporter } = this.#saving;
    const { at, items, payments, people } = await this.#placed(place);
    await orReported(() => source.kept(at), reporter, { action: 'tell the server that the data was saved' });
    this.#last = { at };
    return { file: place.file, items, payments, people, at };
  }

  /** The file made and put whole in its place, which is left empty of it when it could not be; what is told of it. */
  async #placed(place: FilePlace): Promise<BackupTold> {
    const { source, reporter } = this.#saving;
    try {
      const sent = await source.make();
      await place.save(whole(sent));
      return sent.told;
    } catch (error: unknown) {
      await orReported(() => place.leave(), reporter, { action: 'take away the file that did not come' });
      throw error;
    }
  }
}
