// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving the copy's data in memory: files of the data that say whether they were let go, and the moment kept.
 */
import {
  BackupService,
  type BackupLog,
  type DataCounts,
  type DataFile,
  type DataFiles,
} from '../src/application/backup.ts';
import { StoppedMoment } from './access.ts';

/** The two pieces a file of the tests is read in: «invented data», 13 bytes. */
const PIECES = ['invented ', 'data'] as const;

/** Files made in memory, each of `PIECES`. */
export class MemoryDataFiles implements DataFiles {
  /** How many were made. */
  made = 0;
  /** Comes once one was left before its end. */
  readonly left: Promise<void>;
  /** Comes once the first is asked for. */
  readonly asked: Promise<void>;
  readonly #leave: () => void;
  readonly #ask: () => void;
  /** What making the next one waits for. */
  ready: Promise<void> = Promise.resolve();
  /** Why the next one is not made; null: it is. */
  failure: Error | null = null;

  /** None made yet. */
  constructor() {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    this.left = promise.then(() => undefined);
    this.#leave = () => {
      resolve(undefined);
    };
    const asking = Promise.withResolvers<undefined>();
    this.asked = asking.promise.then(() => undefined);
    this.#ask = () => {
      asking.resolve(undefined);
    };
  }

  /** One more file, unless its making was called off. */
  async make(signal: AbortSignal): Promise<DataFile> {
    this.#ask();
    await this.ready;
    signal.throwIfAborted();
    if (this.failure !== null) throw this.failure;
    this.made += 1;
    const pieces = PIECES.map((piece) => new TextEncoder().encode(piece));
    const content = new ReadableStream<Uint8Array>(
      {
        pull: async (controller) => {
          await Promise.resolve();
          const piece = pieces.shift();
          if (piece === undefined) controller.close();
          else controller.enqueue(piece);
        },
        cancel: this.#leave,
      },
      { highWaterMark: 0 },
    );
    return { bytes: 13, content };
  }
}

/** The moment kept in memory, over a copy that holds 7 tasks, 5 payments and 3 people. */
export class MemoryBackupLog implements BackupLog {
  at: string | null = null;

  /** When the data was last saved. */
  last(): Promise<string | null> {
    return Promise.resolve(this.at);
  }

  /** Keep the moment, unless a later one is kept. */
  keep(at: string): Promise<void> {
    if (this.at === null || this.at < at) this.at = at;
    return Promise.resolve();
  }

  /** What the copy holds. */
  counts(): Promise<DataCounts> {
    return Promise.resolve({ items: 7, payments: 5, people: 3 });
  }
}

/** The service over these, at 15 January 2027, 08:00 UTC. */
export function backupOver(files: DataFiles, log: BackupLog): BackupService {
  return new BackupService({ files, log, moment: new StoppedMoment() });
}
