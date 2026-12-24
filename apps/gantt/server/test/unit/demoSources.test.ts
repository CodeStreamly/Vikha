// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the demo is put in through: every part as given, beside a copy that knows its team and holds no workspace. */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import { DEMO_ASKER, demoSources } from '../../src/application/demoSources.ts';
import { openKeptCopy } from '../copying.ts';

test('the demo is put in by one with the owner’s access and no address, into no workspace, among the team given', async () => {
  const { copy } = await openKeptCopy();
  const parts = copy.parts();
  const sources = demoSources(parts);
  assert.deepEqual(await sources.copy.team(), await parts.team.read());
  assert.deepEqual(
    [DEMO_ASKER, sources.copy.held(), sources.cards === parts.cards],
    [{ access: ROLE_TEMPLATES.owner, email: null }, null, true],
  );
});
