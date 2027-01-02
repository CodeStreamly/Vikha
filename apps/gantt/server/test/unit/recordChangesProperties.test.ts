// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing the records of a project, for every set of opened projects: a payment, a procurement and a project's name are
 * changed only by one to whom every project they stand on is opened, before the change and after it, and one who sees
 * only some projects gives theirs no name that reads as the id of another or as one records are kept under.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { NotFoundError } from '../../src/application/money.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { OutOfReachError } from '../../src/domain/seen.ts';
import { makeLogEntry, makeStoredFee } from '../factories.ts';
import { termsChange } from '../moneyServices.ts';
import {
  keptUnderId,
  makeKnown,
  makeLumen,
  makeProjectChange,
  refusal,
  renamingCopy,
  tasksBesideLumen,
  type Renaming,
} from '../projects.ts';
import { makeFee } from '../support.ts';
import { rightsOn } from '../rights.ts';
import type { Access } from '../setAreas.ts';
import { saverOf } from '../savers.ts';

/** The projects of the copy. */
const IDS = ['acmewebsite', 'lumenworks'];

/** Which projects are opened to the person: every one, or some. */
const opened: fc.Arbitrary<Access['projects']> = fc.oneof(fc.constant('all' as const), fc.subarray(IDS));

/** One of the projects. */
const project = fc.constantFrom(...IDS);

/** A project, or none. */
const projectOrNone = fc.option(project, { freq: 3 });

/** A copy of the website and Lumen Works, the first payment kept under this project and the second under Lumen Works. */
async function makeCopy(first = 'acmewebsite'): Promise<Renaming> {
  const copy = await renamingCopy();
  copy.tracker.tasks = tasksBesideLumen();
  await keptUnderId(copy, 'PL-1', first);
  await keptUnderId(copy, 'PL-2', 'lumenworks');
  return copy;
}

/** The project the first or the second payment is of in the copy. */
function projectPaid(id: string): string {
  return id === 'PL-1' ? 'acmewebsite' : 'lumenworks';
}

/** Whether every one of these projects is opened; what is of no project only with every project. */
function areOpened(projects: Access['projects'], touched: readonly (string | null)[]): boolean {
  return projects === 'all' || touched.every((one) => one !== null && projects.includes(one));
}

/** Whether the change was taken; false when it was refused as out of reach, and any other failure fails the test. */
async function isTaken(change: Promise<unknown>): Promise<boolean> {
  try {
    await change;
    return true;
  } catch (error: unknown) {
    if ([NotFoundError, OutOfReachError, RefusedError].some((refused) => error instanceof refused)) return false;
    throw error;
  }
}

test.prop([opened, project, project])(
  'a payment is changed only by one to whom its project is opened, and the one it goes to',
  async (projects, from, to) => {
    const copy = await makeCopy(from);
    const terms = { project: to, title: 'Renamed' };
    const isKept = await isTaken(
      copy.money.change({ id: 'PL-1', seen: 0, ...saverOf(rightsOn(projects)) }, { terms }, termsChange()),
    );
    const kept = await copy.payments.get('PL-1');
    const isAllowed = areOpened(projects, [from, to]);
    assert.deepEqual([isKept, kept?.title === 'Renamed', kept?.project], [isAllowed, isAllowed, isAllowed ? to : from]);
  },
);

test.prop([opened, projectOrNone, projectOrNone, fc.subarray(['PL-1', 'PL-2']), fc.boolean()])(
  'a fee is changed or deleted only by one to whom its project, the one it goes to and its payments’ are opened',
  async (projects, from, to, payments, isDelete) => {
    const copy = await makeCopy();
    const fee = makeStoredFee({ project: from, payments });
    const { log } = await copy.procurements.keep(fee, makeLogEntry('cost.add'), 0);
    const known = payments.filter((id) => areOpened(projects, [projectPaid(id)]));
    const sent = makeFee({ id: 'CO-001', project: to, payments: known, title: 'Renamed', log: [...log] });
    const change = makeLogEntry(isDelete ? 'cost.delete' : 'cost.edit', { comment: 'agreed' });
    const isKept = await isTaken(copy.costs.save(sent, change, saverOf(rightsOn(projects))));
    const kept = await copy.procurements.get('CO-001');
    const isAllowed = areOpened(projects, [from, to, ...payments.map(projectPaid)]);
    assert.deepEqual([isKept, kept?.title === 'Referral fee'], [isAllowed, !isAllowed]);
  },
);

test.prop([opened, project])('a project is renamed only by one to whom it is opened', async (projects, id) => {
  const copy = await makeCopy();
  const isKept = await isTaken(
    copy.naming.change({ id, seen: 0, ...saverOf(rightsOn(projects)) }, { name: 'Garden' }, makeProjectChange()),
  );
  const isAllowed = areOpened(projects, [id]);
  assert.deepEqual([isKept, copy.projects.known.some(({ name }) => name === 'Garden')], [isAllowed, isAllowed]);
});

/** A name no project has, reading as the id of Lumen Works, of its former name, of records kept, or of nothing. */
const names = fc
  .tuple(
    fc.constantFrom('Lumen Works', 'Lumen', 'Old Garden', 'Orchard'),
    fc.constantFrom('\u00e9', '\u00fc', '\u03ba'),
  )
  .map((parts) => parts.join(' '));

test.prop([names, fc.constantFrom('name', 'formerNames')])(
  'one who sees only some projects gives theirs no name that reads as the id of another or of records kept',
  (said, field) => {
    const asked = field === 'name' ? { name: said } : { formerNames: [said] };
    const beside = { held: makeKnown(), others: [makeLumen()], keptUnder: new Set(['oldgarden']) };
    const [refused] = refusal(asked, { ...beside, rights: rightsOn(['acmewebsite']) });
    assert.equal(refused, said.startsWith('Orchard') ? null : field);
  },
);
