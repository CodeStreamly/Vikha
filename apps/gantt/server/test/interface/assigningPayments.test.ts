// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Assigning a payment over HTTP with «remember the name»: the payments' right and the right to name the project, both.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), Nadia owning the copy; the payment is filed under «Unknown», which no project has.
 */
import assert from 'node:assert/strict';
import type { MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { posted, read } from '../authorizing.ts';
import { danasClient, fromDana } from '../grantPeople.ts';
import { termsChange } from '../moneyServices.ts';
import { keptUnderId, renamingCopy, type Renaming } from '../projects.ts';
import type { AccessRole } from '../setAreas.ts';

/**
 * The copy Dana saves in, and her save with this body of the payment filed under «Unknown», unless another is given:
 * assigned to the website, its name remembered.
 */
interface Assigning {
  readonly copy: Renaming;
  readonly save: (over?: Readonly<Record<string, unknown>>, id?: string) => Promise<[number, unknown]>;
}

/** Dana in this role, with this access over it. */
async function assigning(role: AccessRole, access: MemberAccess = {}): Promise<Assigning> {
  const copy = await renamingCopy();
  const dana = await danasClient('read', { dana: { role, access }, swapped: { plan: copy.plans, money: copy.money } });
  const payment = { project: 'acmewebsite', dueByContract: '2027-01-15' };
  const body = { payment, remember: true, seen: 0, change: termsChange('payment.assign') };
  const save: Assigning['save'] = async (over = {}, id = 'PL-3') =>
    read(await dana.fetch(fromDana(posted(`/api/payments/${id}`, { ...body, ...over }))));
  return { copy, save };
}

/** What is kept: the lines of the payment's history, and the former names of the projects known. */
async function kept({ payments, projects }: Renaming): Promise<unknown[]> {
  const names = projects.known.flatMap(({ formerNames }) => formerNames.map(({ name }) => name));
  return [(await payments.get('PL-3'))?.log.length, names];
}

/** The refusal of one who may assign the payment and not name the project. */
const NOT_NAMER = [
  403,
  {
    error:
      'Only one who may change what the project is called may remember this name: assign the payment without remembering it',
  },
];

test('AC6: a manager assigns a payment and its name is remembered, both by the person signed in', async () => {
  const { copy, save } = await assigning('manager');
  const [status, answer] = await save();
  const { payment } = z.object({ payment: z.object({ project: z.string() }) }).parse(answer);
  assert.deepEqual([status, payment.project, await kept(copy)], [200, 'acmewebsite', [1, ['Unknown']]]);
  assert.deepEqual(
    copy.projects.known.map(({ log }) => log?.map(({ by }) => by)),
    [['dev-1']],
  );
});

test('AC7: finance, who may not name a project, is refused the whole change, and assigns without the name', async () => {
  const { copy, save } = await assigning('finance');
  const refused = await save();
  assert.deepEqual([refused, await kept(copy)], [NOT_NAMER, [0, []]]);
  assert.equal((await save({ remember: false }))[0], 200);
  assert.deepEqual(await kept(copy), [1, []]);
});

test('AC7: one who may name the project and not change payments is refused by the payments’ right', async () => {
  const { copy, save } = await assigning('manager', { areas: { money: 'view' } });
  assert.deepEqual(await save(), [403, { error: 'You may not edit the money of this workspace' }]);
  assert.deepEqual(await kept(copy), [0, []]);
});

test('AC7: a manager does not reach a payment under a name nobody has when only some projects are opened to them', async () => {
  const { copy, save } = await assigning('manager', { projects: ['acmewebsite'] });
  assert.deepEqual(await save(), [404, { error: 'no payment PL-3 on the chart' }]);
  assert.deepEqual(await kept(copy), [0, []]);
});

test('AC7: who may name no project is refused a name to remember before the payment is looked for', async () => {
  const { save } = await assigning('finance');
  const [asked, [unnamed]] = [await save({}, 'PL-404'), await save({ remember: false }, 'PL-404')];
  assert.deepEqual([asked, unnamed], [NOT_NAMER, 404]);
});

test('a manager of some projects is refused a name to remember that payments are kept under, the payment as it was', async () => {
  const answered = async (access: MemberAccess): Promise<unknown[]> => {
    const { copy, save } = await assigning('manager', access);
    await keptUnderId(copy, 'PL-2', 'oldgarden');
    await keptUnderId(copy, 'PL-5', 'acmewebsite', { label: 'Old Garden' });
    const [status, answer] = await save({}, 'PL-5');
    const held = await copy.payments.get('PL-5');
    const names = copy.projects.known.flatMap(({ formerNames }) => formerNames.map(({ name }) => name));
    return [status, status === 200 ? null : answer, held?.dueByContract, held?.log.length, names];
  };
  const error = '«Old Garden» would share its address with another project';
  assert.deepEqual(
    [await answered({ projects: ['acmewebsite'] }), await answered({})],
    [
      [422, { error, field: 'formerNames' }, '2026-03-05', 0, []],
      [200, null, '2027-01-15', 1, ['Old Garden']],
    ],
  );
});

test('AC6: a name is remembered only by an assignment: with any other change the save is malformed', async () => {
  const { copy, save } = await assigning('manager');
  const answers = [await save({ change: termsChange('payment.edit') }), await save({ remember: 'Unknown' })];
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 400],
  );
  assert.deepEqual(await kept(copy), [0, []]);
});
