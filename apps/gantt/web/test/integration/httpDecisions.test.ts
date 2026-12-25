// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The decisions about the problems over HTTP, as GanttApp's callbacks send them: a check, a problem and a mark each to
 * its endpoint, answered as kept, and a refusal back with the server's reason.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CheckRecord, DismissRecord } from '../../../design-system/index.d.ts';
import { ConflictError } from '../../src/application/ports.ts';
import { httpDecisions } from '../../src/infrastructure/httpDecisions.ts';
import { httpPayments } from '../../src/infrastructure/httpPayments.ts';
import { httpProjects } from '../../src/infrastructure/httpProjects.ts';
import { httpPersonCards } from '../../src/infrastructure/httpPersonCards.ts';
import { httpTimeOff } from '../../src/infrastructure/httpTimeOff.ts';
import { savingProps, type SavingProps } from '../../src/presentation/savingProps.ts';
import { fakeServer } from '../fixtures.ts';

/** The change GanttApp sends with a decision, its reason given. */
function makeChange(action: string): Parameters<SavingProps['onProblemSave']>[1] {
  return { action, by: 'dev-1', comment: 'agreed with the client', summary: 's' };
}

/** GanttApp's callbacks over this server. */
function saving(server: ReturnType<typeof fakeServer>): SavingProps {
  const over = { money: httpPayments(server.fetchFn), decisions: httpDecisions(server.fetchFn) };
  const people = { timeOff: httpTimeOff(server.fetchFn), cards: httpPersonCards(server.fetchFn) };
  const projects = httpProjects(server.fetchFn);
  const profile = { picture: () => Promise.resolve(null), keep: () => Promise.resolve() };
  return savingProps({ ...over, ...people, projects, profile, reporter: { report: () => undefined } });
}

/** The site's check for late work, as GanttApp hands it over to be switched off. */
const CHECK: CheckRecord = { rule: 'overdue', project: 'site', on: false };

/** The late task as GanttApp hands it over to be said not to be a problem. */
const PROBLEM: DismissRecord = { id: 'overdue:K-1', rule: 'overdue', project: 'site', facts: 'due=2026-12-01' };

/** Who decided and when, as the server answers. */
const SAID = { by: 'dev-1', at: '2026-12-03T14:05', comment: 'agreed with the client' };

void test('AC5: a check is posted by its rule and project with the change, and comes back as kept', async () => {
  const server = fakeServer(200, { check: { ...CHECK, ...SAID } });
  const change = makeChange('check.off');
  assert.deepEqual(await saving(server).onProblemSave(CHECK, change), { ...CHECK, ...SAID });
  const check = { rule: 'overdue', project: 'site' };
  assert.deepEqual(server.calls, [`POST /api/problems/checks ${JSON.stringify({ check, change })}`]);
});

void test('AC6: a problem is posted by its id with the facts the page read, and comes back as kept', async () => {
  const server = fakeServer(200, { problem: { ...PROBLEM, returned: false, ...SAID } });
  const change = makeChange('problem.dismiss');
  assert.deepEqual(await saving(server).onProblemSave(PROBLEM, change), { ...PROBLEM, returned: false, ...SAID });
  const problem = { id: 'overdue:K-1', facts: 'due=2026-12-01' };
  assert.deepEqual(server.calls, [`POST /api/problems ${JSON.stringify({ problem, change })}`]);
});

void test('AC3: a mark is posted as GanttApp gives it', async () => {
  const mark = { key: 'K-1', mark: 'shared', on: true } as const;
  const server = fakeServer(200, { mark });
  const change = makeChange('item.mark');
  await saving(server).onMarkSave(mark, change);
  assert.deepEqual(server.calls, [`POST /api/problems/marks ${JSON.stringify({ mark, change })}`]);
});

void test('the answer «Not agreed» about a milestone’s day is refused with its reason, and nothing is sent', async () => {
  const server = fakeServer(200, {});
  const answer = { why: 'The venue is not booked', asked: 'Vera', again: '2026-12-16' };
  const saved = saving(server).onMarkSave(
    { keys: ['K-1'], mark: 'notAgreed', on: true, answer },
    makeChange('item.mark'),
  );
  await assert.rejects(Promise.resolve(saved), /^Error: Vikha does not keep this answer yet$/u);
  assert.deepEqual(server.calls, []);
});

void test('a refused decision is said with the server’s reason, one about a problem that changed as a conflict', async () => {
  const refused = (status: number, error: string): SavingProps => saving(fakeServer(status, { error }));
  const [check, problem, mark] = ['check.off', 'problem.dismiss', 'item.mark'].map(makeChange);
  assert.ok(check !== undefined && problem !== undefined && mark !== undefined);
  await assert.rejects(refused(403, 'You may not edit the chart').onProblemSave(CHECK, check), /You may not edit/);
  await assert.rejects(refused(409, 'This problem changed').onProblemSave(PROBLEM, problem), ConflictError);
  const item = { key: 'K-1', mark: 'noDate', on: true } as const;
  await assert.rejects(refused(404, 'no task K-1 on the chart').onMarkSave(item, mark), /no task K-1/);
});
