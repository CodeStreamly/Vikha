// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What is read to answer a save that was kept: a database away or busy by then is no reason to call it not kept. */
import { LostAnswerError, StoreAwayError } from './ports.ts';

/**
 * What this reads once the save is kept, and writes beside it.
 *
 * @throws LostAnswerError when the database is away or busy by then: told as not made, the save would be made again.
 */
export async function afterKept<T>(rest: () => Promise<T>): Promise<T> {
  try {
    return await rest();
  } catch (error: unknown) {
    if (!(error instanceof StoreAwayError)) throw error;
    throw new LostAnswerError('The save was kept, and what follows it could not be done', { cause: error });
  }
}
