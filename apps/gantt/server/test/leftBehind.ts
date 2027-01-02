// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A test file leaves the process as it found it, since the next file of its worker goes on in the same one (Vitest's
 * `setupFiles` of the files that share their modules, read again before each of them).
 *
 * @remarks
 * What `vi.spyOn` put in place Vitest takes back after each file by itself. A module replaced in a file that shares its
 * modules would stand for the next one too, or not at all where it was already loaded, so the call is refused.
 */
import assert from 'node:assert/strict';
import { afterAll, vi } from 'vitest';
import { changedSince, standing } from './standing.ts';

/** What a file that shares its modules gets when it replaces one. */
function refused(): never {
  throw new Error(
    'this file shares its modules, so it may not replace one: call vi.mock or vi.doMock by that name, and it is run apart',
  );
}

Object.assign(vi, { mock: refused, doMock: refused });

const found = standing();

afterAll(() => {
  assert.deepEqual(changedSince(found), [], 'the file leaves this changed for the next one in its worker');
});
