// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving all of the copy's data, every workspace's together, to a person's own file, and when that was last done (#260).
 *
 * @remarks
 * Who may is judged before (`interface/rights.ts`).
 */
import { RefusedError } from '../domain/recording.ts';
import { afterKept } from './afterSave.ts';
import type { Moment } from './ports.ts';

/** A file of all the data, made whole. */
export interface DataFile {
  /** Its length. */
  readonly bytes: number;
  /** Its bytes; whatever they are read from is let go once they are read or left. */
  readonly content: ReadableStream<Uint8Array>;
}

/** Where a file of all the data comes from. */
export interface DataFiles {
  /**
   * A new file of the data as it is now; its making ends once the signal is aborted.
   *
   * @throws Error when it could not be made whole, one named `AbortError` when it was called off; nothing of it is left
   * then.
   */
  make(signal: AbortSignal): Promise<DataFile>;
}

/** How much the copy holds, over all of its workspaces. */
export interface DataCounts {
  /** The tasks kept in Vikha. */
  readonly items: number;
  readonly payments: number;
  /** The people on the teams. */
  readonly people: number;
}

/** What the copy keeps about its saved data, and what it holds to be saved. */
export interface BackupLog {
  /** When all of the data was last saved, ISO 8601 in UTC; null before the first time. */
  last(): Promise<string | null>;
  /** Keep the moment in place of the last, unless that one is later. */
  keep(at: string): Promise<void>;
  /** How much there is to save now. */
  counts(): Promise<DataCounts>;
}

/** A file of all the data with its moment and what it holds. */
export interface Backup extends DataFile, DataCounts {
  readonly at: string;
}

/** What saving the data goes through. */
interface Saving {
  readonly files: DataFiles;
  readonly log: BackupLog;
  readonly moment: Moment;
}

/** Saves the copy's data to files, one being made at a time. */
export class BackupService {
  readonly #saving: Saving;
  #isMaking = false;

  /** Over these files, what is kept about them, and now. */
  constructor(saving: Saving) {
    this.#saving = saving;
  }

  /** When all of the data was last saved, ISO 8601 in UTC; null before the first time. */
  last(): Promise<string | null> {
    return this.#saving.log.last();
  }

  /** How much there is to save now. */
  counts(): Promise<DataCounts> {
    return this.#saving.log.counts();
  }

  /**
   * A new file of all the data, its making ended once the signal is aborted; the data counts as saved only once whoever
   * asked for it says that they have it ({@link kept}).
   *
   * @throws RefusedError while another is being made, and Error when it could not be made whole.
   */
  async take(signal: AbortSignal): Promise<Backup> {
    if (this.#isMaking) throw new RefusedError('The data is being saved already: wait for that file');
    this.#isMaking = true;
    try {
      return await this.#made(signal);
    } finally {
      this.#isMaking = false;
    }
  }

  /**
   * Keep the moment told with a file as when the data was last saved, its owner having it; when it was last saved then.
   *
   * @throws RefusedError when the moment is later than now; LostAnswerError when it was kept and could not be read again.
   */
  async kept(at: string): Promise<string | null> {
    const { log, moment } = this.#saving;
    if (Date.parse(at) > moment.seconds() * 1000) {
      throw new RefusedError('The data cannot have been saved later than now');
    }
    await log.keep(at);
    return afterKept(() => log.last());
  }

  /** The file, counted before it is made, so a failure to count leaves no file behind. */
  async #made(signal: AbortSignal): Promise<Backup> {
    const { files, log, moment } = this.#saving;
    const at = new Date(moment.seconds() * 1000).toISOString();
    const counts = await log.counts();
    return { ...counts, at, ...(await files.make(signal)) };
  }
}
