// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Work done on every one of a list, only so many at a time. */

/**
 * Run the work on every one, this many at a time, each next one begun once another is over; after a failure none is
 * begun, and the first to fail is thrown once those begun are over.
 *
 * @remarks
 * Work left running would still read and write after its caller was told that it failed, and has let go of what it held.
 * So that it is over soon, the work is given a signal of the first failure: what only waits ends there.
 */
export async function eachOf<T>(
  all: readonly T[],
  workers: number,
  work: (one: T, failed: AbortSignal) => Promise<void>,
): Promise<void> {
  const left = all.values();
  const failing = new AbortController();
  const { signal } = failing;
  const worker = async (): Promise<void> => {
    for (const one of left) {
      if (signal.aborted) return;
      try {
        await work(one, signal);
      } catch (error: unknown) {
        failing.abort(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, all.length) }, worker));
  signal.throwIfAborted();
}
