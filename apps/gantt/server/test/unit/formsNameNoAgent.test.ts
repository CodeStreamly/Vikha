// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A form of the page never says that an agent made a change (#815): the agent a history names comes from the server
 * alone, so a save that names one is read as the person's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { cardSave } from '../../src/interface/cardBodies.ts';
import { costSave } from '../../src/interface/costBodies.ts';
import { paymentSave } from '../../src/interface/paymentBodies.ts';
import { projectAdd, projectSave } from '../../src/interface/projectBodies.ts';
import { timeOffSave } from '../../src/interface/timeOffBodies.ts';
import { makeCardChange, makeCardSent } from '../cards.ts';
import { termsChange } from '../moneyServices.ts';
import { makeAdding, makeAsked } from '../ownProjects.ts';
import { makePlanCost } from '../planning.ts';
import { makeProjectChange } from '../projects.ts';
import { makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';

/** The save as the page sends it, its change naming an agent. */
function planted(sent: Readonly<Record<string, unknown>>, change: object): string {
  return JSON.stringify({ seen: 1, ...sent, change: { ...change, agent: 'Agent' } });
}

test('#815 AC1: a form that says an agent made its change is read as the person’s own', () => {
  const [terms, adding] = [termsChange('payment.edit'), makeAdding()];
  const receipt = { ...terms, action: 'receipt.add' };
  const debt = { ...terms, action: 'payment.notCome' };
  const back = { ...terms, action: 'payment.restore' };
  const [edited, restored] = [makeProjectChange('project.edit'), makeProjectChange('project.restore')];
  const given = { ...restored, action: 'priority.give' };
  const [cost, bought] = costSave(planted({ cost: makePlanCost() }, { ...terms, action: 'cost.add' }));
  const [paid, late] = [paymentSave(planted({ payment: { received: [] } }, receipt)), paymentSave(planted({}, debt))];
  assert.deepEqual(
    [
      ...[cost.log, bought, paid, late],
      paymentSave(planted({ payment: { title: 'Kick-off' } }, terms)),
      paymentSave(planted({ step: 0 }, back)),
      projectAdd(planted({ project: { ...makeAsked(), formerNames: [] } }, adding)).change,
      projectSave(planted({ project: { name: 'Harbor' } }, edited)).change,
      projectSave(planted({ step: 0 }, restored)).change,
      projectSave(planted({ project: { priorities: null }, seen: null, moves: [] }, given)).change,
      timeOffSave(planted({ id: null, off: makeSentTimeOff() }, makeTimeOffChange('timeOff.ask'))).change,
      cardSave(planted({ card: makeCardSent() }, makeCardChange())).change,
    ],
    [
      ...[[], { ...terms, action: 'cost.add' }, { seen: 1, received: [], change: receipt }, { seen: 1, said: debt }],
      { seen: 1, asked: { terms: { title: 'Kick-off' }, remember: false }, change: terms },
      { seen: 1, asked: { step: 0 }, change: back },
      ...[adding, edited, restored, given, makeTimeOffChange('timeOff.ask'), makeCardChange()],
    ],
  );
});
