// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who is sent the company's other costs, and who adds, changes, deletes and puts one back, in each ready role.
 *
 * @remarks
 * The copy keeps two of no project: the rent is on the list and the bookkeeping was deleted. Dana has the role
 * (`test/grantPeople.ts`).
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { makeLogEntry } from '../factories.ts';
import { danasClient, type DanasClient } from '../grantPeople.ts';
import { makeRent } from '../otherCosts.ts';
import { costSaved, costsSentTo } from '../savingCosts.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** The project of the fixtures. */
const WEBSITE = 'acmewebsite';

/** The office rent of the company, on the list. */
const LISTED = makeRent({ id: 'CO-001' });

/** The accounting of the company, deleted. */
const DELETED = makeRent({ id: 'CO-002', category: 'accounting', title: 'Bookkeeping' });

/** Dana's client over a copy that keeps the two costs, Dana kept as `dana` says. */
async function danaAs(dana: Partial<WorkspaceMember>): Promise<DanasClient> {
  const { plan, costs } = await services(folder(), new KeptReports());
  const change = { by: 'dev-1', comment: 'the lease', summary: 'Kept' };
  const add = { ...change, action: 'cost.add' } as const;
  await costs.save({ ...LISTED, id: null }, add, OWNERS_RIGHTS);
  const second = await costs.save({ ...DELETED, id: null }, add, OWNERS_RIGHTS);
  await costs.save(second, { ...change, action: 'cost.delete' }, OWNERS_RIGHTS);
  return danasClient('propose', { dana, swapped: { plan, costs } });
}

/** The page's own copy of a cost of this version, as its window sends it back. */
function opened(cost: typeof LISTED, client: DanasClient): Promise<object> {
  return costsSentTo(client).then((sent) => sent.find(({ id }) => id === cost.id) ?? cost);
}

/** The deleted cost as the page that deleted it holds it: with the one line it had before. */
const HELD = {
  ...DELETED,
  log: [makeLogEntry('cost.add' as const, { at: '2026-12-03T20:15', summary: 'Kept', comment: 'the lease' })],
};

/** What Dana is sent, and what their adding, changing, putting back and deleting is answered with. */
async function reachOf(dana: Partial<WorkspaceMember>): Promise<unknown[]> {
  const client = await danaAs(dana);
  const sent = (await costsSentTo(client)).map(({ id }) => id);
  const [added] = await costSaved(client, makeRent({ category: 'bank', title: 'Bank fees' }));
  const [changed] = await costSaved(client, await opened(LISTED, client), 'cost.edit');
  const [back] = await costSaved(client, HELD, 'cost.restore');
  const [deleted] = await costSaved(client, await opened(LISTED, client), 'cost.delete');
  return [sent, added, changed, back, deleted];
}

test.each([
  ['owner', [['CO-001'], 200, 200, 200, 200]],
  ['manager', [['CO-001'], 200, 200, 200, 403]],
  ['finance', [['CO-001'], 200, 200, 200, 200]],
  ['sponsor', [['CO-001'], 403, 403, 403, 403]],
  ['client', [[], 403, 403, 403, 403]],
  ['product', [[], 403, 403, 403, 403]],
  ['member', [[], 403, 403, 403, 403]],
  ['resources', [[], 403, 403, 403, 403]],
  ['office', [[], 403, 403, 403, 403]],
  ['observer', [[], 403, 403, 403, 403]],
] as const)('AC7: a cost of the whole company, to «%s» on every project', async (role, reach) => {
  assert.deepEqual(await reachOf({ role }), reach);
});

test.each(['manager', 'finance', 'sponsor'] as const)(
  'AC5 AC7: «%s» of one project is not sent a cost of the whole company, and does nothing with it',
  async (role) => {
    assert.deepEqual(await reachOf({ role, access: { projects: [WEBSITE] } }), [[], 403, 403, 403, 403]);
  },
);

test('AC5: a manager of one project keeps another cost of that project, and cannot make it the whole company’s', async () => {
  const client = await danaAs({ role: 'manager', access: { projects: [WEBSITE] } });
  const [status, kept] = await costSaved(client, makeRent({ project: WEBSITE }));
  const [moved] = await costSaved(client, { ...kept, project: null }, 'cost.edit');
  const sent = (await costsSentTo(client)).map(({ id, project }) => [id, project]);
  assert.deepEqual([status, moved, sent], [200, 403, [['CO-003', WEBSITE]]]);
});
