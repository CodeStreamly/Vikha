// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The sources of a workspace's use cases: the plan and the copy given, and the time of whichever workspace is held. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { workspaceSources } from '../../src/application/copyParts.ts';
import { makeNewcomer, openCopy } from '../copying.ts';

test('the use cases read the plan and the copy they are given, and the day and minute of the workspace held at each call', async () => {
  const { copy } = await openCopy();
  const plan = copy.parts().plans;
  const { plans, copy: read, clock } = workspaceSources({ plan, workspace: copy });
  const before = [clock.today(), clock.minute()];
  await copy.welcome(makeNewcomer());
  assert.deepEqual(
    [plans === plan, read === copy, before, [clock.today(), clock.minute()]],
    [true, true, ['2026-12-03', 'now in UTC'], ['2026-12-04', 'now in Europe/Kyiv']],
  );
});
