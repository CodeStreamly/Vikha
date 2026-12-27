// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp saves, handed on: each callback gives its store what the window gave it, and answers GanttApp with what
 * the store kept.
 *
 * @remarks
 * The callbacks for the problems' decisions run over HTTP in `test/integration/httpDecisions.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttCost } from '@vikha/domain';
import type { ProfileStore } from '../../../src/application/profile.ts';
import type { SavedTimeOff } from '../../../src/application/timeOff.ts';
import { savingProps, type SavingProps } from '../../../src/presentation/savingProps.ts';
import { fee, makePayment, makePaymentLogEntry, reporter } from '../../fixtures.ts';
import type { WindowTask } from '../../../src/application/ownTaskChange.ts';
import { makeOwnTask } from '../../ownTasks.ts';

/** Where GanttApp's callbacks keep what they are given. */
type Stores = Parameters<typeof savingProps>[0];

/** Who saves, why and in words what. */
const SAID = { by: 'dev-1', comment: 'as agreed', summary: 's' };

/** The photo Dana put in. */
const PHOTO = 'data:image/png;base64,iVBORw0KGgoA';

const unused = (): Promise<never> => Promise.reject(new Error('unused'));

/** The stores GanttApp saves to, each refusing what it is asked, save the ones given. */
function makeStores(over: Partial<Stores>): Stores {
  return {
    money: { save: unused, rate: unused, keep: unused },
    decisions: { check: unused, problem: unused, mark: unused },
    projects: { add: unused, rename: unused },
    timeOff: { save: unused },
    cards: { save: unused },
    profile: { picture: unused, keep: unused },
    work: { save: unused, idsKept: (task) => task },
    tasks: { save: unused },
    reporter: reporter(),
    ...over,
  };
}

/** GanttApp's callbacks over these stores. */
const saving = (over: Partial<Stores>): SavingProps => savingProps(makeStores(over));

/** Three days Dana asked off, as kept: waiting since 3 Dec 2026. */
function makeKeptTimeOff(): SavedTimeOff {
  const days = { id: 'off-1', person: 'dev-1', from: '2026-12-07', to: '2026-12-09', hours: null } as const;
  const asked = { state: 'asked', asked: '2026-12-03', by: null, source: null } as const;
  return { ...days, kind: 'leave', note: '', reason: '', ...asked };
}

/** A store's save that answers this, and everything it was handed, call by call. */
function fakeSave<T>(kept: T): { readonly handed: unknown[][]; readonly save: (...given: unknown[]) => Promise<T> } {
  const handed: unknown[][] = [];
  return {
    handed,
    save: (...given) => {
      handed.push(given);
      return Promise.resolve(kept);
    },
  };
}

void test('a payment GanttApp saves reaches the money store with its change, and comes back as kept', async () => {
  const [opened, kept] = [makePayment(), makePayment({ log: [makePaymentLogEntry()] })];
  const { handed, save } = fakeSave(kept);
  const change = { action: 'receipt.add', ...SAID } as const;
  const saved = await saving({ money: { save, rate: unused, keep: unused } }).onPaymentSave(opened, change);
  assert.deepEqual([handed, saved], [[[opened, change]], kept]);
});

void test('a change of an invoice, which Vikha does not keep, is refused with its reason and reaches no store', async () => {
  const { handed, save } = fakeSave(makePayment());
  const { onPaymentSave } = saving({ money: { save, rate: unused, keep: unused } });
  const refused = onPaymentSave(makePayment(), { action: 'invoice.add', ...SAID });
  await assert.rejects(Promise.resolve(refused), /^Error: Vikha does not keep changes of an invoice yet$/u);
  assert.deepEqual(handed, []);
});

void test('a procurement GanttApp saves reaches the money store with its change, and comes back as kept', async () => {
  const added = fee();
  const { handed, save } = fakeSave<GanttCost>({ ...added, kind: 'fee', id: 'CO-001', log: [] });
  const change = { action: 'cost.add', ...SAID } as const;
  const saved = await saving({ money: { save: unused, rate: unused, keep: save } }).onCostSave(added, change);
  assert.deepEqual([handed, saved], [[[added, change]], { ...added, id: 'CO-001' }]);
});

void test('a project GanttApp saves reaches the projects’ store by its id, and comes back whole with what was kept', async () => {
  const { handed, save } = fakeSave({ name: 'Acme Shop', code: 'SHOP' });
  const project = { id: 'acme', name: 'Shop', own: true, formerNames: [] };
  const change = { action: 'project.edit', ...SAID } as const;
  const saved = await saving({ projects: { add: unused, rename: save } }).onProjectSave(project, change);
  assert.deepEqual(handed, [['acme', project, change]]);
  assert.deepEqual(saved, { id: 'acme', name: 'Acme Shop', code: 'SHOP', own: true, formerNames: [] });
});

void test('time off GanttApp saves reaches its store with its change, and comes back as kept', async () => {
  const off = { person: 'dev-1', from: '2026-12-07', to: '2026-12-09' };
  const { handed, save } = fakeSave(makeKeptTimeOff());
  const change = { action: 'timeOff.ask', ...SAID } as const;
  const saved = await saving({ timeOff: { save } }).onTimeOffSave(off, change);
  assert.deepEqual([handed, saved], [[[off, change]], makeKeptTimeOff()]);
});

void test('a person’s card GanttApp saves reaches the cards’ store with its change, and comes back as kept', async () => {
  const person = { id: 'dev-1', name: 'Dana', short: 'D', norm: 40 };
  const kept = { ...person, leave: { days: 24 } };
  const { handed, save } = fakeSave(kept);
  const change = { action: 'person.edit', ...SAID } as const;
  const saved = await saving({ cards: { save } }).onPersonSave(person, change);
  assert.deepEqual([handed, saved], [[[person, change]], kept]);
});

void test('the viewer’s photo taken away reaches the profile store as none, and put back as the picture it was', async () => {
  const { handed, save } = fakeSave(undefined);
  const profile: ProfileStore = { picture: () => Promise.resolve(PHOTO), keep: save };
  const { onProfileSave } = saving({ profile });
  await onProfileSave('dev-1', { picture: null });
  await onProfileSave('dev-1', { picture: '/api/people/dev-1/picture?v=a' });
  assert.deepEqual(handed, [
    ['dev-1', { picture: null }],
    ['dev-1', { picture: PHOTO }],
  ]);
});

void test('a change of the statuses and types reaches their keeper with the lists GanttApp made of them', async () => {
  const lists = { statuses: [], types: [] };
  const { handed, save } = fakeSave(undefined);
  const change = { action: 'work.remove', list: 'statuses', id: 'hold', to: null, ...SAID } as const;
  await saving({ work: { save, idsKept: (task) => task } }).onWorkSave(lists, change);
  assert.deepEqual(handed, [[lists, change]]);
});

void test('a task kept in Vikha GanttApp saves reaches its keeper with its change, and comes back as kept', async () => {
  const [next, kept] = [makeOwnTask(), makeOwnTask({ title: 'Checkout by card' })];
  const { handed, save } = fakeSave(kept);
  const change = { action: 'item.edit', ...SAID } as const;
  assert.equal(await saving({ tasks: { save } }).onItemSave(next, change), kept);
  assert.deepEqual(handed, [[next, change]]);
});

void test('a task is saved by the ids the keeper of the lists gives its status and its type', async () => {
  const { handed, save } = fakeSave(makeOwnTask());
  const work = { save: unused, idsKept: (task: WindowTask) => ({ ...task, state: `server-${task.state ?? ''}` }) };
  const change = { action: 'item.edit', ...SAID } as const;
  await saving({ tasks: { save }, work }).onItemSave(makeOwnTask({ state: 'made' }), change);
  assert.deepEqual(handed, [[makeOwnTask({ state: 'server-made' }), change]]);
});
