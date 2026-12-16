// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Building the plan: what a failing source costs, payments attached from the database, and one build at a time, with
 * a fake for every port.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { JiraItems, PaymentsStore } from '../../src/application/ports.ts';
import { messageOf, PlanService, type PlanSources } from '../../src/application/refresh.ts';
import type { RawItem } from '../../src/domain/raw.ts';
import type { Team } from '../../src/domain/team.ts';
import { CLOCK, importedDoc, loadedPayments, MemoryPayments, rawItems } from '../support.ts';

/** A team of one. */
const TEAM: Team = {
  timezone: 'Europe/Kyiv',
  members: [{ id: 'dev-1', name: 'Dana', weekHours: 40, aliases: [], email: '', away: [] }],
};

/** Jira that counts its pulls, or fails them. */
class FakeJira implements JiraItems {
  pulls = 0;
  readonly #items: RawItem[];
  readonly #fail: boolean;

  /** Jira holding these items. */
  constructor(items: RawItem[], fail = false) {
    this.#items = items;
    this.#fail = fail;
  }

  /** A pull, or the error of Jira down. */
  pull(): Promise<void> {
    if (this.#fail) return Promise.reject(new Error('Jira down'));
    this.pulls += 1;
    return Promise.resolve();
  }

  /** The items. */
  items(): Promise<RawItem[]> {
    return Promise.resolve(this.#items);
  }

  /** When it was pulled. */
  pulledAt(): Promise<string> {
    return Promise.resolve('2026-12-03T19:40');
  }
}

/** A source that fails. */
function down(): Promise<never> {
  return Promise.reject(new Error('down'));
}

/** The sources of a plan: this Jira, the team of one, these payments (none by default), the clock. */
function planSources(jira: JiraItems, payments: PaymentsStore = new MemoryPayments()): PlanSources {
  return { jira, team: { read: () => Promise.resolve(TEAM) }, payments, clock: CLOCK };
}

test('the last plan is built from the cache without pulling', async () => {
  const jira = new FakeJira(rawItems());
  const built = await new PlanService(planSources(jira)).last();
  assert.deepEqual([jira.pulls, built.plan.asOf], [0, '2026-12-03T19:40']);
  assert.ok(built.notes.includes('Payments: none imported yet; the chart shows no payments'));
});

test('a refresh pulls and reads the priorities', async () => {
  const jira = new FakeJira(rawItems());
  const priorities = { read: () => Promise.resolve({ 'Acme — Website': 9 }) };
  const built = await new PlanService({ ...planSources(jira), priorities }).refresh();
  assert.deepEqual([jira.pulls, built.plan.projects[0]?.priority], [1, 9]);
});

test('Jira failing is an error', async () => {
  const service = new PlanService(planSources(new FakeJira(rawItems(), true)));
  await assert.rejects(service.refresh(), /Jira down/);
});

test('other sources failing cost only themselves', async () => {
  const sources = { ...planSources(new FakeJira(rawItems())), priorities: { read: down }, calendar: { events: down } };
  const built = await new PlanService(sources).refresh();
  assert.ok(built.plan.items.length > 0);
  assert.ok(built.notes.includes('Confluence priorities not read: down'));
  assert.ok(built.notes.includes('Time off calendar not read: down'));
});

test('payments are attached as of the import', async () => {
  const built = await new PlanService(planSources(new FakeJira(rawItems()), await loadedPayments())).last();
  assert.equal(built.plan.paymentsAsOf, '2026-12-01T10:00');
  assert.equal(built.plan.finance?.reporting, 'USD');
  assert.ok(built.notes.includes('Payments: PL-3: no Jira project for «Unknown»; listed as not on the chart'));
  assert.deepEqual(
    built.plan.unplaced?.map((u) => u.id),
    ['PL-3'],
  );
});

test('a saved receipt reaches the last plan without a pull, and the notes are not doubled', async () => {
  const store = await loadedPayments();
  const jira = new FakeJira(rawItems());
  const service = new PlanService(planSources(jira, store));
  await service.last();
  const entry = {
    at: '2026-12-03T20:10',
    by: 'dev-1',
    action: 'receipt.delete',
    summary: 'Removed',
    comment: 'no',
  } as const;
  await store.keepReceipts('PL-5', [], entry);
  await service.reloadPayments();
  const { plan, notes } = await service.last();
  assert.deepEqual([jira.pulls, plan.paymentsAsOf], [0, '2026-12-03T20:10']);
  assert.deepEqual(plan.payments?.find((p) => p.id === 'PL-5')?.received, []);
  assert.equal(notes.filter((note) => note.startsWith('Payments: ')).length, 2);
});

test('reloading before any build waits for the first', async () => {
  const service = new PlanService(planSources(new FakeJira(rawItems()), await loadedPayments()));
  await service.reloadPayments();
  assert.equal((await service.last()).plan.paymentsAsOf, '2026-12-01T10:00');
});

test('payments changed elsewhere show on the next read', async () => {
  const store = new MemoryPayments();
  const service = new PlanService(planSources(new FakeJira(rawItems()), store));
  assert.equal((await service.last()).plan.payments, undefined);
  await store.load(importedDoc(), '2026-12-03T23:40');
  assert.equal((await service.last()).plan.paymentsAsOf, '2026-12-03T23:40');
});

test('a failed refresh does not stop the next build', async () => {
  const service = new PlanService(planSources(new FakeJira(rawItems(), true)));
  await assert.rejects(service.refresh(), /Jira down/);
  assert.equal((await service.last()).plan.today, '2026-12-03');
  assert.equal(await service.pulledAt(), '2026-12-03T19:40');
});

test('the message of anything thrown', () => {
  assert.equal(messageOf(new Error('broken')), 'broken');
  assert.equal(messageOf('plain'), 'plain');
});
