// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Work done on every one of a list, only so many at a time. */

/** Run the work on every one, this many at a time, each next one begun once another is over. */
export async function eachOf<T>(all: readonly T[], workers: number, work: (one: T) => Promise<void>): Promise<void> {
  const left = all.values();
  const worker = async (): Promise<void> => {
    for (const one of left) await work(one);
  };
  await Promise.all(Array.from({ length: Math.min(workers, all.length) }, worker));
}
