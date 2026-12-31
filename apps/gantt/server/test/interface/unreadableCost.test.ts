// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A save that holds no cost, as the server's reports show it: by its own name, with what was wrong in it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { costSave, UnreadableCostError } from '../../src/interface/costBodies.ts';

/** The error a body that is no cost's save is refused with. */
function refusedOf(text: string): unknown {
  try {
    return costSave(text);
  } catch (error: unknown) {
    return error;
  }
}

test('a save with no cost in it is refused by its own name, with each field that was wrong kept beside', () => {
  const refused = refusedOf('{}');
  assert.ok(refused instanceof UnreadableCostError);
  const { issues } = z.instanceof(z.ZodError).parse(refused.cause);
  assert.deepEqual([refused.name, issues.map(({ path }) => path)], ['UnreadableCostError', [['cost'], ['change']]]);
});
