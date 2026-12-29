// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the plan through the use case: a follower without a mark starts now and is told nothing, one with a mark
 * is told what is new, and each hears only what their access lets them see of the plan (no money without the money
 * area, no one over capacity without the load area, only their own projects); the load is judged by Settings' rules.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, RoleKind, Settings } from '@vikha/domain';
import { test } from 'vitest';
import { planEventsOver, PlanEventsService } from '../../src/application/planEvents.ts';
import type { Clock, SettingsStore } from '../../src/application/ports.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam, openKeptCopy } from '../copying.ts';
import { makeEmail, makeLogEntry } from '../factories.ts';
import { makeEmptyPlan, makeInvoicedPlan, makeMilestone, makeMove, makePlanPayment } from '../planning.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsBy, rightsOn, rightsTo } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** The team's clock: 3 Dec 2026, 20:15. */
const CLOCK: Clock = { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' };

/** Shared settings kept with these values, or none kept yet. */
function makeSettings(settings: Settings | null = null): Pick<SettingsStore, 'read'> {
  return { read: () => Promise.resolve(settings === null ? null : { settings, version: 1 }) };
}

/** The use case over this plan as last built, and these settings. */
function makeService(plan: GanttPlan, settings = makeSettings()): PlanEventsService {
  const copy = { held: () => makeKeptWorkspace(), team: async () => teamFrom(makeSeedTeam()) };
  const plans = { last: () => Promise.resolve({ plan, notes: [] }) };
  return new PlanEventsService({ plans, copy, clock: CLOCK, settings });
}

/** A plan with a receipt on a payment and a milestone late since 2 Dec, both of the site. */
function makeFollowedPlan(): GanttPlan {
  const payments = [
    makePlanPayment({ received: [{ date: '2026-12-03', amount: 1000 }], log: [makeLogEntry('receipt.add')] }),
  ];
  return makeEmptyPlan({ payments, items: [makeMilestone({ due: '2026-12-01' })] });
}

/** The ids of the events of this kind told to one with this access from a mark of 1 Dec. */
async function told(name: 'payment.received' | 'milestone.late', access: Access): Promise<string[]> {
  const page = await makeService(makeFollowedPlan()).since(
    name,
    { day: '2026-12-01', heard: [] },
    { rights: rightsTo(access), email: null, most: 100 },
  );
  return page.events.map((event) => event.id);
}

test('a follower without a mark starts now: told nothing, with the mark of one who heard it all', async () => {
  const page = await makeService(makeFollowedPlan()).since('payment.received', null, {
    rights: OWNERS_RIGHTS,
    email: null,
    most: 100,
  });
  assert.deepEqual(page, {
    events: [],
    mark: { day: '2026-12-03', heard: ['payment.received:P-1:0'] },
    hasMore: false,
  });
});

test('the money area hears of money received; one without it does not, though both hear of the late milestone', async () => {
  const { finance, member } = ROLE_TEMPLATES;
  assert.deepEqual(
    [
      await told('payment.received', finance),
      await told('payment.received', member),
      await told('milestone.late', member),
    ],
    [['payment.received:P-1:0'], [], ['milestone.late:AC-1:2026-12-01']],
  );
});

test('money received is told by the right to see payments alone, a late milestone to whoever sees the project', async () => {
  const plan = makeFollowedPlan();
  const heard = async (kind: RoleKind): Promise<string[]> => {
    const role = { id: 'R-1', name: 'Own', can: { [kind]: { do: ['see' as const], whose: 'projects' as const } } };
    const ask = { rights: rightsBy(role, plan), email: null, most: 100 };
    const names = ['payment.received', 'milestone.late'] as const;
    const pages = names.map((name) => makeService(plan).since(name, { day: '2026-12-01', heard: [] }, ask));
    return (await Promise.all(pages)).flatMap(({ events }) => events.map(({ id }) => id));
  };
  assert.deepEqual(
    [await heard('payments'), await heard('plan'), await heard('costs')],
    [
      ['payment.received:P-1:0', 'milestone.late:AC-1:2026-12-01'],
      ['milestone.late:AC-1:2026-12-01'],
      ['milestone.late:AC-1:2026-12-01'],
    ],
  );
});

test('one limited to other projects hears nothing of the site', async () => {
  const elsewhere: Access = { ...ROLE_TEMPLATES.owner, projects: ['app'] };
  assert.deepEqual([await told('milestone.late', elsewhere), await told('payment.received', elsewhere)], [[], []]);
});

test('the events over a copy follow the plan and the day of the workspace it holds', async () => {
  const { copy } = await openKeptCopy();
  const page = await planEventsOver(copy, makeSettings()).since('procurement.added', null, {
    rights: OWNERS_RIGHTS,
    email: null,
    most: 100,
  });
  assert.deepEqual([page.events, page.mark.day, page.hasMore], [[], '2026-12-04', false]);
});

/** A plan where Dana's 50 hours of the week of 7 Dec 2026 are over her 40-hour norm. */
function makeOverloadedPlan(): GanttPlan {
  const work = makeMilestone({
    key: 'AC-2',
    type: 'task',
    assignee: 'dana',
    start: '2026-12-07',
    due: '2026-12-11',
    estimate: 50,
  });
  return makeEmptyPlan({ items: [work], people: [{ id: 'dana', name: 'Dana', short: 'D', norm: 40 }] });
}

test('a person over capacity is told to one with the load area, by the share Settings allows', async () => {
  const mark = { day: '2026-12-01', heard: [] };
  const ask = (access: Access): Parameters<PlanEventsService['since']>[2] => ({
    rights: rightsTo(access),
    email: null,
    most: 100,
  });
  const { owner, client } = ROLE_TEMPLATES;
  const heard = async (service: PlanEventsService, access: Access): Promise<string[]> =>
    (await service.since('person.over_capacity', mark, ask(access))).events.map((event) => event.id);
  assert.deepEqual(
    [
      await heard(makeService(makeOverloadedPlan()), owner),
      await heard(makeService(makeOverloadedPlan()), { ...owner, areas: { ...owner.areas, load: 'none' } }),
      await heard(makeService(makeOverloadedPlan(), makeSettings({ loadOver: 130 })), owner),
      await heard(makeService(makeOverloadedPlan()), client),
    ],
    [['person.over_capacity:dana:2026-12-07'], [], [], []],
  );
});

test('one limited to a project hears of its people over capacity and of themselves, never of another project’s', async () => {
  const [base, mark] = [makeOverloadedPlan(), { day: '2026-12-01', heard: [] }];
  const projects = ['app', 'site'].map((id) => ({ id, name: id, priority: 1, team: id === 'app' ? ['dana'] : [] }));
  const plan = { ...base, projects, items: base.items.map((item) => ({ ...item, project: 'app' })) };
  const heard = async (open: string[]): Promise<string[]> => {
    const ask = { rights: rightsOn(open, plan), email: makeEmail(), most: 100 };
    return (await makeService(plan).since('person.over_capacity', mark, ask)).events.map((event) => event.id);
  };
  assert.deepEqual([await heard(['app']), await heard(['site'])], [['person.over_capacity:dana:2026-12-07'], []]);
});

test('one without the money area hears of no invoice milestone', async () => {
  const mark = { day: '2026-12-01', heard: [] };
  const invoiced = makeInvoicedPlan();
  const plan = { ...invoiced, items: invoiced.items.map((item) => ({ ...item, history: [makeMove()] })) };
  const heard = async (access: Access): Promise<string[]> =>
    (
      await makeService(plan).since('milestone.moved', mark, { rights: rightsTo(access), email: null, most: 100 })
    ).events.map(({ id }) => id.split(':')[1] ?? '');
  assert.deepEqual(
    [await heard(ROLE_TEMPLATES.member), await heard(ROLE_TEMPLATES.finance)],
    [['AC-2'], ['AC-2', 'AC-8']],
  );
});
