// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a body is refused for, for the tests of the bounds a save is read by. */
import { ZodError } from 'zod';

/** A text of this many letters. */
export function long(letters: number): string {
  return 'a'.repeat(letters);
}

/** Where each finding about this body stands, once read, and none when it is taken; any other failure is thrown on. */
export function wrongIn(reading: (text: string) => unknown, body: object): string[] {
  try {
    reading(JSON.stringify(body));
    return [];
  } catch (error: unknown) {
    if (error instanceof ZodError) return error.issues.map(({ path }) => path.join('.'));
    throw error;
  }
}
