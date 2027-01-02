// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which fields of a task kept in Vikha its reader is sent, when they are sent it whole and when they are not. */
import assert from 'node:assert/strict';
import { canonical, type GanttItem } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { isFieldSent } from '../../src/domain/seenItems.ts';
import { makeFindable, makeSearched, makeWritten } from '../finding.ts';
import { makeMoved } from '../ownTasks.ts';
import { rightsBy } from '../rights.ts';

/** A milestone that says something in every field a person can change. */
const makeFullStone = (): GanttItem =>
  makeFindable('HARB-1', {
    ...{ type: 'epic', kind: 'epic', status: 'Blocked', state: 'blocked', statusName: 'Stuck', kindName: 'Release' },
    ...{ parent: 'HARB-2', epic: 'HARB-2', start: '2026-12-01', due: '2026-12-20', began: '2026-12-01' },
    ...{ closed: '2026-12-02', assignee: 'pm-1', owner: 'pm-1', estimate: 8, remaining: 3, blocks: ['HARB-2'] },
    ...{ labels: ['Launch'], description: 'One card', criteria: ['It is charged'], comments: [makeWritten('Ready?')] },
    ...{ spent: 2, history: [makeMoved('todo', 'blocked')] },
    ...{ blockedSince: '2026-12-01', blockedNote: 'Bank', notBefore: '2026-12-01', notAfter: '2026-12-31' },
  });

test('of a task not sent whole the fields it still says are those sent, of one sent whole every field', () => {
  const over = makeFindable('HARB-2', { type: 'epic', kind: 'epic' });
  const plan = makeSearched([makeFullStone(), over]);
  const own = { id: 'own', name: 'Own', can: { tasks: { do: ['see'], whose: 'own' } } } as const;
  const viewer = { rights: rightsBy(own, plan, { person: 'dev-1' }), team: new Set<string>() };
  const [whole, stone] = [plan, planSeen(plan, viewer)].map(({ items }) => items.find(({ key }) => key === 'HARB-1'));
  assert.ok(whole !== undefined && stone !== undefined);
  const fields = Object.keys(whole).filter((field): field is keyof GanttItem => field in whole);
  const said = fields.filter((field) => canonical(stone[field]) === canonical(whole[field]));
  assert.deepEqual(
    [fields.filter((field) => isFieldSent(stone, field)), fields.filter((field) => isFieldSent(whole, field))],
    [said, fields],
  );
});
