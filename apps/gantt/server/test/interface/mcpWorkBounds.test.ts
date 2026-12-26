// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What an agent may say of an entry of the statuses and types: how long a word, how many statuses, in any spelling (#241). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeLumenWork, makeWorkStatus, statusCalled } from '../work.ts';
import { makeWorkingAgent, WHY } from '../workingAgent.ts';

test('an entry is said within bounds: a word of 1 to 64 letters, at most 200 statuses for a type', async () => {
  const { call, work } = await makeWorkingAgent();
  const through = (count: number) => ({ type: 'shoot', statuses: Array.from({ length: count }, () => 'ideas') });
  const answers = [
    await call('change_status', { status: '  ', name: 'Montage', ...WHY }),
    await call('change_status', { status: 'x'.repeat(65), name: 'Montage', ...WHY }),
    await call('change_status', { status: 'x'.repeat(64), name: 'Montage', ...WHY }),
    await call('change_type', { ...through(201), ...WHY }),
    await call('change_type', { ...through(200), ...WHY }),
  ];
  const there = 'There are: «Ideas» (ideas), «In the cut» (cut), «Aired» (aired)';
  assert.deepEqual(
    [answers.map(([, words]) => words), work.lines],
    [
      [
        'Input validation error: Invalid arguments for tool change_status: status: Too small: expected string to have >=1 characters',
        'Input validation error: Invalid arguments for tool change_status: status: Too big: expected string to have <=64 characters',
        `No status is called «${'x'.repeat(64)}». ${there}`,
        'Input validation error: Invalid arguments for tool change_type: statuses: Too big: expected array to have <=200 items',
        'Work must be able to start and to finish in the statuses of a type',
      ],
      [],
    ],
  );
});

test('a name is found however its accented letters are spelt', async () => {
  const lumen = makeLumenWork();
  const premiere = makeWorkStatus({ id: 'shown', name: 'Premi\u00e8re', means: 'done' });
  const { call, work } = await makeWorkingAgent({ lists: { ...lumen, statuses: [...lumen.statuses, premiere] } });
  await call('change_status', { status: 'Premie\u0300re', name: 'Shown', ...WHY });
  assert.equal(statusCalled(work.lists, 'shown').name, 'Shown');
});
