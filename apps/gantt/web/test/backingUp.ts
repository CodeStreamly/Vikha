// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Saving all of the copy's data in the page's tests: a server that sends a file, and a person's places in memory. */
import type { BackupSent, BackupSource, BackupTold, FilePlace, FilePlaces } from '../src/application/backup.ts';

/** What the server tells of the file of the tests, «invented data»: its 13 bytes hold 7 tasks, 5 payments, 3 people. */
export const TOLD: BackupTold = { at: '2027-01-15T08:00:00.000Z', bytes: 13, items: 7, payments: 5, people: 3 };

/** These words as a file on its way, in two pieces. */
export function streamOf(text = 'invented data'): ReadableStream<Uint8Array> {
  const pieces = [text.slice(0, 4), text.slice(4)].map((piece) => new TextEncoder().encode(piece));
  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      for (const piece of pieces) controller.enqueue(piece);
      controller.close();
    },
  });
}

/** The copy's data at a server that saved it on 29 December and sends this now. */
export function backupSource(over: Partial<BackupSent> = {}): BackupSource {
  return {
    last: () => Promise.resolve({ at: '2026-12-29T21:05:00Z' }),
    make: () => Promise.resolve({ told: TOLD, content: streamOf(), ...over }),
    kept: () => Promise.resolve(),
  };
}

/** A person's places in memory: the names offered, what lies there by name, and those left empty. */
export class MemoryPlaces implements FilePlaces {
  readonly offered: string[] = [];
  readonly kept = new Map<string, string>();
  readonly left: string[] = [];
  /** The name the person gives the file; null: they close the window. */
  named: string | null = 'my copy.dump';

  /** The place of that name. */
  choose(name: string): Promise<FilePlace | null> {
    this.offered.push(name);
    const file = this.named;
    if (file === null) return Promise.resolve(null);
    return Promise.resolve({
      file,
      save: async (content) => {
        this.kept.set(file, await new Response(content).text());
      },
      leave: () => {
        this.left.push(file);
        return Promise.resolve();
      },
    });
  }
}
