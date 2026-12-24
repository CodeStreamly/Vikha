// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The services over an empty copy are what their tests take them for: no workspace, no sign-in, nothing read yet. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { serveEmpty } from '../servingEmpty.ts';

test('the services over an empty copy hold no workspace, sign nobody in, and have read nothing', async () => {
  const { memory, served, read, signing } = await serveEmpty();
  assert.deepEqual(
    [memory.copy.held(), served.workspace === memory.copy, served.signIn, signing.own.identities(), read],
    [null, true, null, null, []],
  );
});
