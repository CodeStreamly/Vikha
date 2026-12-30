// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the tasks' pulls go, as the plan says it (#128): the zone of its times and why the last pull failed, in words of
 * our own, told to whoever follows only when the reason changes.
 */
import assert from 'node:assert/strict';
import { taskPlacesOf, PULL_FAILURES, type PullFailure } from '@vikha/domain';
import { test } from 'vitest';
import type { PullState } from '../../src/application/ports.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { partNotes, PrioritiesUnreadError, prioritiesNote, pullFailureWords } from '../../src/domain/pullFailure.ts';
import { builtAsked } from '../../src/domain/planAsk.ts';
import { builtSeen } from '../../src/domain/seen.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { settingsText } from '../../src/infrastructure/settings.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeEmptyPlan, makeViewer } from '../planning.ts';
import { MemoryPayments, team } from '../support.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

/** A plan whose source fails its next pulls for `source.failing` (null: they work), and how often it told a change. */
function makeService() {
  const source: { failing: PullFailure | null } = { failing: null };
  let state: PullState | null = { source: 'Board', failure: null };
  const told = { times: 0 };
  const sources = makePlanSources(new MemoryPayments());
  const pull = (): Promise<void> => {
    state = { source: 'Board', failure: source.failing };
    return source.failing === null ? Promise.resolve() : Promise.reject(new Error('HTTP 401 for https://acme.example'));
  };
  const plans = new PlanService({
    ...sources,
    tasks: { ...sources.tasks, pull, pullState: () => Promise.resolve(state) },
    team: { read: () => Promise.resolve({ ...team(), timezone: 'Asia/Tbilisi' }) },
    tell: () => ((told.times += 1), Promise.resolve()),
  });
  const disconnect = (): void => {
    state = null;
  };
  return { plans, source, told, disconnect };
}

test('AC1: the plan says where its tasks come from and which zone its times are in, read or refreshed', async () => {
  const { plans } = makeService();
  const read = (await plans.last()).plan.sync;
  assert.deepEqual(
    [read, (await plans.refresh()).plan.sync],
    [
      { source: 'Board', timezone: 'Asia/Tbilisi' },
      { source: 'Board', timezone: 'Asia/Tbilisi' },
    ],
  );
});

test("AC2: a failed pull leaves its kind and Vikha's words for it on the last plan, none of the error's own", async () => {
  const { plans, source } = makeService();
  source.failing = 'signIn';
  await assert.rejects(plans.refresh(), {
    message: 'the access token has expired or was revoked',
    cause: new Error('HTTP 401 for https://acme.example'),
  });
  assert.deepEqual((await plans.last()).plan.sync, {
    source: 'Board',
    timezone: 'Asia/Tbilisi',
    failure: 'signIn',
    error: 'the access token has expired or was revoked',
  });
});

test('AC2: each kind of failure has its own fixed words', () => {
  assert.deepEqual(
    PULL_FAILURES.map((failure) => pullFailureWords(failure)),
    [
      'the access token has expired or was revoked',
      'the tracker account may not read the project',
      'the tracker or its project was not found at the address in the settings',
      'the tracker asked to wait: too many requests',
      'the tracker did not answer',
      'the tracker gave an answer Vikha could not read',
      'some of the chosen projects could not be read; the others are up to date',
      'the tasks could not be read',
    ],
  );
});

test('why the priorities were not read is said in words of their own page, and of an error of no known kind that alone', () => {
  const kinds = ['signIn', 'access', 'missing', 'busy', 'silent', 'unreadable', 'other'] as const;
  const errors = [...kinds.map((kind) => new PrioritiesUnreadError(kind)), new Error('HTTP 418')];
  assert.deepEqual(errors.map(prioritiesNote), [
    'Priorities not read: the access token has expired or was revoked',
    'Priorities not read: the tracker account may not read their page',
    'Priorities not read: their page was not found at the address in the settings',
    'Priorities not read: the tracker asked to wait: too many requests',
    'Priorities not read: the tracker did not answer',
    'Priorities not read: their page gave an answer Vikha could not read',
    'Priorities not read: their page could not be read',
    'Priorities not read: their page could not be read',
  ]);
});

test('of all the kinds only a reading of a part adds a note, which names no project', () => {
  const notes = PULL_FAILURES.map((failure) =>
    partNotes({ sync: { source: 'Board', timezone: 'Europe/Kyiv', failure } }),
  );
  const part = 'Some of the chosen projects could not be read; the others are up to date';
  assert.deepEqual(notes, [[], [], [], [], [], [], [part], []]);
});

test('AC2: whoever follows is told when the reason appears or changes, not at each failure for the same one', async () => {
  const { plans, source, told } = makeService();
  const seen: unknown[] = [];
  for (const failing of ['signIn', 'signIn', 'silent'] as const) {
    source.failing = failing;
    const refused: unknown = await plans.refresh().catch((error: unknown) => error);
    seen.push([refused instanceof Error, told.times]);
  }
  assert.deepEqual(seen, [
    [true, 1],
    [true, 1],
    [true, 2],
  ]);
});

test("AC3: the threshold is kept among the workspace's settings as the page sends it", () => {
  assert.deepEqual(settingsText('{"staleHours": 12}'), { staleHours: 12 });
});

test('AC4: a refresh that works takes the reason off its own plan and the next ones, and tells it', async () => {
  const { plans, source, told } = makeService();
  source.failing = 'silent';
  await assert.rejects(plans.refresh(), /^Error: the tracker did not answer$/);
  source.failing = null;
  const fresh = (await plans.refresh()).plan.sync;
  assert.deepEqual(
    [fresh, (await plans.last()).plan.sync, told.times],
    [{ source: 'Board', timezone: 'Asia/Tbilisi' }, { source: 'Board', timezone: 'Asia/Tbilisi' }, 2],
  );
});

test('AC5: with no tracker the plan says nothing of pulls, nor once the one it had is gone', async () => {
  const { plans, disconnect } = makeService();
  const didSay = 'sync' in (await plans.last()).plan;
  disconnect();
  assert.deepEqual([didSay, 'sync' in (await plans.last()).plan], [true, false]);
});

test("AC5: the demo's invented tasks never go stale", async () => {
  const tracker = new DemoTracker({ today: () => '2026-12-18', minute: () => '2026-12-18T09:30' });
  assert.equal(await tracker.pullState(), null);
});

test('whoever sees the plan sees how its pulls go: a client of one project, and an agent that filters', () => {
  const failed = { failure: 'silent' as const, error: 'the tracker did not answer' };
  const sync = { source: 'Board', timezone: 'Europe/Kyiv', ...failed };
  const seen = builtSeen(
    { plan: makeEmptyPlan({ sync }), notes: [] },
    makeViewer({ ...ROLE_TEMPLATES.client, projects: ['site'] }),
  );
  const asked = builtAsked(seen, { projects: ['site'] }, { me: null, today: '2026-12-03', places: taskPlacesOf([]) });
  assert.deepEqual([seen.plan.sync, asked.plan.sync], [sync, sync]);
});
