// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save goes by what its person, their client or the workspace's key may do when it is written: one whose rights are
 * others by then looks again first, and one whose place is as it was has it kept.
 *
 * @remarks
 * A receipt is kept once the plan has come; a task, a priority and what a project works with in the plan's own line
 * (`test/waitingSaves.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { KEY } from '../agent.ts';
import { makeKeySet } from '../agentKeys.ts';
import { moneyWorks, plannedWorks, type Named } from '../changingWorks.ts';
import { endIn } from '../lettingIn.ts';
import { EVERYTHING, roleWith } from '../oneRight.ts';
import { rankingWorks } from '../rankingWorks.ts';
import { byAgent, onPage, type Meanwhile } from '../waitingSaves.ts';

/** A receipt recorded, a task made, a priority added, and a project given its priorities. */
const WORKS: readonly Named[] = [...moneyWorks(), ...plannedWorks(), ...rankingWorks()].filter(([name]) =>
  ['a receipt recorded', 'a task made', 'a priority added', 'a project given its priorities'].includes(name),
);

/** What one is told whose rights are others than those they opened it with. */
const CHANGED =
  'What you may do in this workspace changed since you opened it. Look at it again, then make your change.';

/** What a client is told whose token or key opens the workspace no more. */
const WORN = 'This token or key works no longer: renew the token, or take the key the workspace has now';

/** What changes of Dana's rights, each told apart by what it is. */
const CHANGES: readonly (readonly [what: string, meanwhile: Meanwhile])[] = [
  ['whose role is another by then', ({ setDana }) => setDana({ role: 'client' })],
  ['who sees one project alone by then', ({ setDana }) => setDana({ access: { projects: ['harbor'] } })],
  [
    'whose role deletes no payment by then',
    ({ members }) => void members.held.splice(0, 1, roleWith(EVERYTHING.filter((tick) => tick !== 'payments.delete'))),
  ],
];

for (const [name, work] of WORKS) {
  test.each(CHANGES)(`AC2: ${name} by one %s is refused with the way on, nothing kept`, async (_what, meanwhile) => {
    const [page, agent] = [await onPage(work, meanwhile), await byAgent(work, meanwhile)];
    assert.deepEqual([page, agent], [[[[403, CHANGED], false]], [[CHANGED, false]]]);
  });

  test(`AC4: ${name} by one whose place was kept again as it was is kept`, async () => {
    const again: Meanwhile = ({ setDana }) => setDana({});
    const [page, agent] = [await onPage(work, again), await byAgent(work, again)];
    assert.deepEqual([page, agent], [[['done', true]], [['done', true]]]);
  });

  test.each<readonly [string, Meanwhile, string]>([
    [
      'that may only read by then',
      async ({ store }) => {
        await store.setRights('client-2', 'read');
      },
      'This client may only read: the person who connected it can let it record changes in Settings → Connections',
    ],
    [
      'that was ended by then',
      ({ store }) => {
        endIn(store, 'workspace-1');
      },
      WORN,
    ],
    [
      'whose token ran out by then',
      ({ moment }) => {
        moment.at += 3601;
      },
      WORN,
    ],
  ])(`AC2: ${name} by a client %s is refused with why, nothing kept`, async (_what, meanwhile, why) => {
    assert.deepEqual(await byAgent(work, meanwhile), [[why, false]]);
  });

  test(`AC2: ${name} with a key the workspace replaced by then is refused, nothing kept`, async () => {
    const replaced: Meanwhile = async ({ keys }) => {
      await keys.replace(keyDigest('another'), makeKeySet(), 'mark-1');
    };
    assert.deepEqual(await byAgent(work, replaced, KEY), [[WORN, false]]);
  });

  test(`AC4: ${name} with the key the workspace has still is kept`, async () => {
    assert.deepEqual(await byAgent(work, () => undefined, KEY), [['done', true]]);
  });
}
