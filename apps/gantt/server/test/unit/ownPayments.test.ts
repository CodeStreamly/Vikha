// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The payments of a project made in Vikha itself: the one it was made for, under a name no project had, is assigned to
 * it, and counts on the plan as any project's.
 *
 * @remarks
 * The third payment of the fixtures is filed under «Unknown», the workspace's one project being «Acme — Website».
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { termsChange } from '../moneyServices.ts';
import { harborMade } from '../ownProjects.ts';
import { renamingCopy, type Renaming } from '../projects.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** The payments on the chart and those off it, each with its project. */
async function placed({ plans }: Renaming): Promise<(readonly [string | null, string | null | undefined])[][]> {
  const { plan } = await plans.last();
  return [plan.payments ?? [], plan.unplaced ?? []].map((all) => all.map(({ id, project }) => [id, project] as const));
}

test('AC2 AC3: the payment a project was made for is on it and on the chart once assigned, beside every other', async () => {
  const copy = await renamingCopy();
  const made = await harborMade(copy, { name: 'Unknown' });
  const [, waiting] = await placed(copy);
  const asked = { terms: { project: made.id, dueByContract: '2027-01-15' }, remember: true };
  await copy.money.change({ id: 'PL-3', seen: 0, rights: OWNERS_RIGHTS }, asked, termsChange('payment.assign'));
  const [charted, left] = await placed(copy);
  assert.deepEqual(
    [made.id, waiting?.map(([id]) => id), left, charted?.filter(([id]) => id === 'PL-3')],
    ['unknown', ['PL-3'], [], [['PL-3', 'unknown']]],
  );
  assert.equal(
    charted?.some(([, project]) => project === 'acmewebsite'),
    true,
  );
});
