// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A payment under a name no project has: where it waits, what assigning it leaves in its history, and the name
 * remembered with it for the next payment.
 *
 * @remarks
 * The third payment of the fixtures is filed under «Unknown», the workspace's one project being «Acme — Website».
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { TermsAsked } from '../../src/domain/changingTerms.ts';
import { ConflictError } from '../../src/domain/conflict.ts';
import type { RawPaymentsDoc } from '../../src/domain/raw.ts';
import { termsChange } from '../moneyServices.ts';
import { makeKnown, makeLumen, makeProjectChange, renamingCopy, type Renaming } from '../projects.ts';
import { importedDoc, sourcedTasks } from '../support.ts';
import { NamingRefusedError, NOT_REMEMBERED } from '../../src/domain/naming.ts';
import { rightsBy } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The payment assigned to the website by one who sees every project, its name remembered unless told otherwise. */
function assign(copy: Renaming, over: Partial<TermsAsked> = {}, seen = 0): ReturnType<Renaming['money']['change']> {
  const asked = { terms: { project: 'acmewebsite', dueByContract: '2027-01-15' }, remember: true, ...over };
  return copy.money.change({ id: 'PL-3', seen, ...BY_ITSELF }, asked, termsChange('payment.assign'));
}

/** The payments that wait off the chart, each with its name and why. */
async function waiting(copy: Renaming): Promise<string[][]> {
  const { plan } = await copy.plans.last();
  return (plan.unplaced ?? []).map(({ id, label, reason }) => [id, label, reason]);
}

/** The website as the plan shows it: its former names, and each line of its history as its author, reason and words. */
async function website(copy: Renaming): Promise<unknown[]> {
  const { plan } = await copy.plans.last();
  const { formerNames, log = [] } = plan.projects.find(({ id }) => id === 'acmewebsite') ?? {};
  return [formerNames, log.map(({ action, by, comment, summary }) => [action, by, comment, summary])];
}

/** The payments file with this row alone. */
function fileOf(row: NonNullable<RawPaymentsDoc['payments']>[number]): Parameters<Renaming['money']['importFile']>[0] {
  return { read: () => Promise.resolve({ payments: [row] }) };
}

test('AC5: a payment under a name nobody has waits under it, a pull too, until assigned; that is a line of its history', async () => {
  const copy = await renamingCopy();
  await copy.plans.refresh();
  const before = await waiting(copy);
  const { project, log } = await assign(copy, { remember: false });
  assert.deepEqual([before, await waiting(copy), project], [[['PL-3', 'Unknown', 'noProject']], [], 'acmewebsite']);
  assert.deepEqual(
    log?.map(({ action, by, comment }) => [action, by, comment]),
    [['payment.assign', 'pm-1', 'annex 2 signed']],
  );
  assert.match(log.map(({ summary }) => summary).join(), /project «Unknown» \(not in the plan\) → Acme — Website/u);
});

test('AC5: a file’s payment under a name nobody has is not put on a project by its client’s name', () => {
  const [payment] = importedDoc({ payments: [{ id: 'PL-8', project: 'Zeta Portal', client: 'Acme' }] }).payments;
  assert.deepEqual([payment?.project, payment?.label], [null, 'Zeta Portal']);
});

test('AC6: the name remembered is a former name with no day, told by a line of the project’s own history', async () => {
  const copy = await renamingCopy();
  await assign(copy);
  assert.deepEqual(await website(copy), [
    [{ name: 'Unknown', until: null }],
    [
      [
        ...['project.edit', 'pm-1', 'Remembered as a payment under this name was assigned to the project'],
        'Project changed: former names added: «Unknown»',
      ],
    ],
  ]);
});

test('AC6: the next payment under the name goes to the project without asking', async () => {
  const copy = await renamingCopy();
  await assign(copy);
  await copy.money.importFile(fileOf({ id: 'PL-9', project: ' unknown ', amount: 100, due_by_contract: '2027-02-01' }));
  const { plan } = await copy.plans.last();
  assert.equal(plan.payments?.find(({ id }) => id === 'PL-9')?.project, 'acmewebsite');
});

test('AC6: assigned without remembering, the name is not the project’s', async () => {
  const copy = await renamingCopy();
  await assign(copy, { remember: false });
  assert.deepEqual(await website(copy), [undefined, []]);
});

test('AC6: a name another project had is refused, and the payment is not assigned either', async () => {
  const lumen = makeLumen({ formerNames: [{ name: 'Unknown', until: '2026-11-01' }] });
  const copy = await renamingCopy([lumen]);
  await assert.rejects(assign(copy), { field: 'formerNames', message: '«Unknown» is taken by «Lumen Works»' });
  assert.deepEqual(await waiting(copy), [['PL-3', 'Unknown', 'noProject']]);
  assert.deepEqual((await copy.payments.get('PL-3'))?.log, []);
});

test('AC6: an assignment of a payment changed since is refused, and the name is not remembered', async () => {
  const copy = await renamingCopy();
  await assign(copy, { remember: false });
  await assert.rejects(assign(copy), ConflictError);
  assert.deepEqual(copy.projects.known, [makeKnown()]);
});

test('AC6: a project of the plan that was not kept yet, its tracker giving no ids, keeps the name too', async () => {
  const copy = await renamingCopy([]);
  copy.tracker.tasks = sourcedTasks();
  copy.projects.known = [];
  await copy.plans.refresh();
  await assign(copy);
  assert.deepEqual(
    copy.projects.known.map(({ id, formerNames }) => [id, formerNames]),
    [['acmewebsite', [{ name: 'Unknown', until: null }]]],
  );
});

test('AC6: a name the project already had is remembered once', async () => {
  const known = makeKnown({ formerNames: [{ name: 'UNKNOWN', until: '2026-11-01' }] });
  const copy = await renamingCopy([known]);
  const { project } = await assign(copy);
  assert.deepEqual([project, copy.projects.known], ['acmewebsite', [known]]);
});

test('one who changes the payments and not the plan assigns one, remembers no name and names no project', async () => {
  const copy = await renamingCopy([makeKnown()]);
  const can = { payments: { do: ['see', 'change'], whose: 'projects' } } as const;
  const ground = { projects: [{ id: 'acmewebsite', team: [] }], people: [] };
  const rights = rightsBy({ id: 'R-1', name: 'Books', can }, ground);
  const terms = { project: 'acmewebsite', dueByContract: '2027-01-15' };
  const send = (remember: boolean): ReturnType<Renaming['money']['change']> =>
    copy.money.change({ id: 'PL-3', seen: 0, ...saverOf(rights) }, { terms, remember }, termsChange('payment.assign'));
  await assert.rejects(send(true), new NamingRefusedError(NOT_REMEMBERED));
  const { project } = await send(false);
  const opened = { id: 'acmewebsite', seen: 0, ...saverOf(rights) };
  await assert.rejects(copy.naming.change(opened, { code: 'AW' }, makeProjectChange()), NamingRefusedError);
  assert.deepEqual([project, copy.projects.known], ['acmewebsite', [makeKnown()]]);
});
