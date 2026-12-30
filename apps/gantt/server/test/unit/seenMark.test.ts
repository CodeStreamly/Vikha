// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's mark: two people of one access share it, what one may not see leaves it as it was, what they may see
 * changes it, and the order the same things are read back in does not.
 */
import assert from 'node:assert/strict';
import {
  factsOfProblem,
  problemSettingsOf,
  problemsOf,
  workspaceMember,
  type Dismissal,
  type Settings,
  type SettingValue,
} from '@vikha/domain';
import { test } from 'vitest';
import { seenMark, type Shown } from '../../src/domain/seenMark.ts';
import { makeOwnRole } from '../changingRoles.ts';
import { makeDismissed } from '../decisions.ts';
import { makeConnection, makeEmail, makeLogEntry } from '../factories.ts';
import { DECIDING, makeApproved, makeDecidedPlan, makeMemberAccess, makePeoplePlan } from '../namedPeople.ts';
import { makeIcon, makeWorkspaceHolidays } from '../workspaces.ts';
import {
  makeDayAway,
  makeEmptyPlan,
  makeInvoicedPlan,
  makeMilestone,
  makePlanPayment,
  makeViewer,
  viewerOver,
} from '../planning.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** What the workspace holds: an empty plan and nothing else, unless given. */
function makeShown(over: Partial<Shown> = {}): Shown {
  return {
    name: 'Acme',
    logo: null,
    built: { plan: makeEmptyPlan(), notes: [] },
    today: '2026-12-03',
    settings: null,
    workspace: null,
    problems: { to: 'github' },
    members: [],
    roles: [],
    connections: [],
    agentKey: null,
    ...over,
  };
}

/** The settings window's view of Acme. */
function makeView(name = 'Acme'): NonNullable<Shown['workspace']> {
  const tracker = {
    site: '',
    email: '',
    projects: [],
    prioritiesPage: '',
    tokenSet: false,
    fields: null,
    statuses: null,
  };
  const holidays = makeWorkspaceHolidays();
  const calendars = { calendar: '', teamCalendar: null, connectsCalendar: false };
  const rest = { ...calendars, timezone: 'UTC', team: [], ai: null, automations: [], fixed: [], example: false };
  return { name, logo: null, address: 'acme', tracker, holidays, ...rest, problems: { to: 'github' } };
}

/** The mark with its digest left out: the texts themselves. */
function markOf(over: Partial<Shown>, access: Access = ROLE_TEMPLATES.owner, person: string | null = null): string {
  const shown = makeShown(over);
  return seenMark(shown, viewerOver(shown.built.plan, makeViewer(access, person)), (text) => text);
}

/** Which roles' marks differ from the ones over the bare workspace. */
function movedFor(over: Partial<Shown>): string[] {
  const roles = ['owner', 'manager', 'member', 'finance', 'client'] as const;
  return roles.filter((role) => markOf(over, ROLE_TEMPLATES[role]) !== markOf({}, ROLE_TEMPLATES[role]));
}

test('AC2: each thing the workspace holds moves the mark of those who may see it, and of nobody else', () => {
  const payments = [makePlanPayment()];
  const members = [workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'member' })];
  const all = ['owner', 'manager', 'member', 'finance', 'client'];
  assert.deepEqual(
    {
      firstPayment: movedFor({ built: { plan: makeEmptyPlan({ payments }), notes: [] } }),
      paymentNote: movedFor({ built: { plan: makeEmptyPlan(), notes: ['Payments: none imported yet'] } }),
      member: movedFor({ members }),
      roles: movedFor({ roles: [makeOwnRole()] }),
      workspace: movedFor({ workspace: makeView() }),
      name: movedFor({ name: 'Lumen Works' }),
      logo: movedFor({ logo: makeIcon() }),
      problems: movedFor({ problems: { to: 'off' } }),
      settings: movedFor({ settings: { settings: { motto: 'Ship it' }, version: 1 } }),
    },
    {
      firstPayment: ['owner', 'manager', 'member', 'finance'],
      paymentNote: ['owner', 'manager', 'finance'],
      member: ['owner', 'manager', 'member', 'finance'],
      roles: ['owner', 'manager'],
      workspace: ['owner', 'manager'],
      name: all,
      logo: all,
      problems: all,
      settings: all,
    },
  );
});

test('a payment for a project already paid moves the mark of those with the money area alone', () => {
  const paidWith = (...ids: string[]): Partial<Shown> => ({
    built: { plan: makeEmptyPlan({ payments: ids.map((id) => makePlanPayment({ id })) }), notes: [] },
  });
  const roles = ['owner', 'manager', 'member', 'finance', 'client'] as const;
  assert.deepEqual(
    roles.filter(
      (role) => markOf(paidWith('P-1', 'P-2'), ROLE_TEMPLATES[role]) !== markOf(paidWith('P-1'), ROLE_TEMPLATES[role]),
    ),
    ['owner', 'manager', 'finance'],
  );
});

test('why somebody is away moves the mark of the person themselves and of one who may edit time off alone', () => {
  const away = (note: string): Partial<Shown> => ({
    built: { plan: makeEmptyPlan({ timeOff: [makeDayAway({ note })] }), notes: [] },
  });
  const { member, owner } = ROLE_TEMPLATES;
  const cases = [
    [member, 'dev-1'],
    [member, 'pm-1'],
    [owner, null],
  ] as const;
  assert.deepEqual(
    cases.map(([access, person]) => markOf(away('Sick'), access, person) !== markOf(away('Trip'), access, person)),
    [true, false, true],
  );
});

test('a change of an invoice task moves the mark of those with the money area alone', () => {
  const titled = (title: string): Partial<Shown> => {
    const { items, ...plan } = makeInvoicedPlan();
    const invoice = makeMilestone({ key: 'AC-9', type: 'task', assignee: 'dev-9', title, invoice: true });
    return { built: { plan: { ...plan, items: [...items, invoice] }, notes: [] } };
  };
  const roles = ['owner', 'manager', 'member', 'finance'] as const;
  assert.deepEqual(
    roles.filter((role) => markOf(titled('One'), ROLE_TEMPLATES[role]) !== markOf(titled('Two'), ROLE_TEMPLATES[role])),
    ['owner', 'manager', 'finance'],
  );
});

test('a word that a problem is not one moves the mark of whoever has it in their own plan, on the facts they have', () => {
  const items = [makeMilestone({ due: '2026-12-01', status: 'In Progress', cat: 'progress' })];
  const said = (...dismissed: Dismissal[]): Partial<Shown> => {
    return { built: { plan: makePeoplePlan({ items, dismissed }), notes: [] } };
  };
  const { owner, member, manager } = ROLE_TEMPLATES;
  const readers = [owner, member, { ...manager, projects: ['site'] }, { ...manager, projects: ['app'] }];
  const movedBy = (one: Dismissal): boolean[] =>
    readers.map((access) => markOf(said(one), access) !== markOf(said(), access));
  assert.deepEqual(
    [movedBy(makeDismissed()), movedBy(makeDismissed({ facts: 'due=2026-11-01;status=In Progress' }))],
    [
      [true, true, true, false],
      [true, false, false, false],
    ],
  );
});

test('such a word moves the mark by the problems of the team’s day, found by the workspace’s own limits', () => {
  const late = makeMilestone({ due: '2026-12-01', status: 'In Progress', cat: 'progress' });
  const blocked = makeMilestone({ key: 'AC-2', status: 'Blocked', cat: 'progress', blockedSince: '2026-12-01' });
  const plan = makePeoplePlan({ items: [late, blocked] });
  const [limits, today] = [{ blockedLimit: 1 }, '2026-12-03'];
  const settings = { settings: limits, version: 1 };
  const found = problemsOf({ ...plan, today }, problemSettingsOf(limits));
  const isMoved = (rule: string, over: Partial<Shown>): boolean => {
    const dismissed = found
      .filter((one) => one.rule === rule)
      .map((one) => makeDismissed({ id: one.id, rule, facts: factsOfProblem(one) }));
    const marks = [
      { ...plan, dismissed: [] },
      { ...plan, dismissed },
    ].map((one) => markOf({ ...over, built: { plan: one, notes: [] } }, ROLE_TEMPLATES.member));
    return marks[0] !== marks[1];
  };
  assert.deepEqual(
    [
      [isMoved('blockedLong', { settings }), isMoved('blockedLong', {})],
      [isMoved('overdue', { today }), isMoved('overdue', { today: '2026-11-30' })],
    ],
    [
      [true, false],
      [true, false],
    ],
  );
});

test('the hours of one there by name alone move the mark of nobody but who is sent their records', () => {
  const plan = makePeoplePlan({ ...makeDecidedPlan(), timeOff: [makeApproved('dev-1', 'dev-9')] });
  const hoursOf = (person: string, hours: number): Partial<Shown> => ({
    built: { plan, notes: [] },
    settings: { settings: { people: { [person]: { hours } } }, version: 1 },
  });
  const moved = [DECIDING, makeMemberAccess('all'), ROLE_TEMPLATES.owner].map((access) =>
    ['pm-1', 'dev-9'].map(
      (person) => markOf(hoursOf(person, 90), access, 'dev-1') !== markOf(hoursOf(person, 80), access, 'dev-1'),
    ),
  );
  assert.deepEqual(moved, [
    [true, false],
    [true, false],
    [true, true],
  ]);
});

test('the settings’ entries of one known from an invoice task alone move the mark of those with the money area', () => {
  const none: Settings = { people: {}, peopleOrder: [], hiddenPeople: [] };
  const entries: Settings[] = [
    { people: { 'dev-9': { hours: 80 } } },
    { peopleOrder: ['dev-9'] },
    { hiddenPeople: ['dev-9'] },
  ];
  const markWith = (settings: Settings, access: Access): string =>
    markOf({ built: { plan: makePeoplePlan(), notes: [] }, settings: { settings, version: 1 } }, access);
  const moved = [makeMemberAccess('all'), ROLE_TEMPLATES.owner].map((access) =>
    entries.map((entry) => markWith({ ...none, ...entry }, access) !== markWith(none, access)),
  );
  assert.deepEqual(moved, [
    [false, false, false],
    [true, true, true],
  ]);
});

test('a change in another project leaves the mark of one limited to the site as it was', () => {
  const [site, all] = [{ ...ROLE_TEMPLATES.owner, projects: ['site'] }, ROLE_TEMPLATES.owner];
  const changed = (at: string): Partial<Shown> => {
    const log = [makeLogEntry('receipt.add', { at: `${at}T10:00` })];
    const items = [makeMilestone(), makeMilestone({ key: 'AC-2', project: 'app', created: at })];
    const payments = [makePlanPayment({ project: 'app', log })];
    const dates = { historyStart: at, paymentsAsOf: `${at}T10:00` };
    return { built: { plan: makeEmptyPlan({ items, payments, ...dates }), notes: [] } };
  };
  assert.deepEqual(
    [site, all].map((access) => markOf(changed('2026-10-01'), access) !== markOf(changed('2026-10-02'), access)),
    [false, true],
  );
});

test('AC4: the first half of the mark is the access alone, the second what is seen with it', () => {
  const digest = (text: string): string => `<${String(text.includes('"chart"'))}:${String(text.includes('"plan"'))}>`;
  assert.equal(seenMark(makeShown(), makeViewer(ROLE_TEMPLATES.member), digest), '<true:false>.<false:true>');
});

test('AC3: a client’s rights and name move the mark; each call it makes, and who allowed it, do not', () => {
  const moves = (over: Partial<Shown['connections'][number]>): boolean =>
    markOf({ connections: [makeConnection(over)] }) !== markOf({ connections: [makeConnection()] });
  assert.deepEqual(
    {
      rights: moves({ rights: 'propose' }),
      name: moves({ name: 'Lumen Agent' }),
      used: moves({ lastUsedAt: 1_800_000_600 }),
      person: moves({ person: { email: makeEmail(), name: 'Dana' } }),
    },
    { rights: true, name: true, used: false, person: false },
  );
});

test('the agent key read for its owner moves what they see: a first one, the next one and none again', () => {
  const marks = [null, 'mark-1', 'mark-2'].map((agentKey) => markOf({ agentKey }));
  assert.deepEqual([new Set(marks).size, markOf({ agentKey: null })], [3, marks[0]]);
});

test('the same things read back with their keys in another order make the same mark; a list in another order does not', () => {
  const kept = (motto: SettingValue): Partial<Shown> => ({ settings: { settings: { motto }, version: 1 } });
  assert.equal(markOf(kept({ b: 1, a: { d: 2, c: 3 } })), markOf(kept({ a: { c: 3, d: 2 }, b: 1 })));
  assert.notEqual(markOf(kept(['a', 'b'])), markOf(kept(['b', 'a'])));
});

test('#427: a reading of the team’s calendar moves no mark; one that stops answering, or lacks time off, moves those of the settings', () => {
  const connected = (syncedAt: string | null, why: 'down' | null, unwritten = 0): Partial<Shown> => {
    const teamCalendar = { ...{ account: makeEmail(), id: 'team-calendar', calendars: [] }, syncedAt, why, unwritten };
    return { workspace: { ...makeView(), teamCalendar } };
  };
  const [read, later, down] = [
    connected('2026-12-03T14:05', null),
    connected('2026-12-03T14:20', null),
    connected(null, 'down'),
  ];
  assert.equal(markOf(read), markOf(later));
  const moved = [down, connected('2026-12-03T14:05', null, 1), { workspace: makeView() }];
  assert.deepEqual(
    moved.map((shown) => markOf(shown) === markOf(read)),
    [false, false, false],
  );
});
