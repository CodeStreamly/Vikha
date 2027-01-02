// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the team through the use case: everyone on the plan by the ids money is recorded under, the work email only
 * with the people area, the days away only with the time off area, and why somebody is away and what is left of their
 * leave only for one who may edit time off and for the person themselves.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, Settings } from '@vikha/domain';
import { test } from 'vitest';
import { readPeople } from '../../src/application/people.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { makeKeptTimeOff } from '../timeOff.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { rightsTo } from '../rights.ts';
import { chartPersonOf } from '../../src/application/author.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';
import { askerWith } from '../savers.ts';

/** A member's rights with these areas changed. */
function makeAreas(areas: Partial<Access['areas']> = {}): Access {
  const { member } = ROLE_TEMPLATES;
  return { ...member, areas: { ...member.areas, ...areas } };
}

/** Dana, who holds the site's milestone, away sick; Pat away for two hours; and Lee. */
function makeTeamPlan() {
  return makeEmptyPlan({
    items: [makeMilestone({ assignee: 'dev-1' })],
    people: [
      { id: 'dev-1', name: 'Dana Developer', short: 'DD', norm: 30 },
      { id: 'pm-1', name: 'Pat', short: 'P', norm: 40 },
      { id: 'dev-9', name: 'Lee', short: 'L', norm: 40 },
    ],
    timeOff: [
      { person: 'dev-1', from: '2026-12-07', to: '2026-12-08', note: 'Dana - sick', hours: null },
      { person: 'pm-1', from: '2026-12-09', to: '2026-12-09', note: 'Pat - dentist', hours: 2 },
    ],
  });
}

/** The team of this plan as one with this access, known by this email, reads it; Pat owns the copy, matched to their person. */
async function readBy(access: Access, email: string | null, kept: { plan?: GanttPlan; settings?: Settings } = {}) {
  const matches = { [makeEmail('pat')]: 'pm-1' };
  const workspace = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('pat'), matches });
  const copy = { held: () => makeKeptWorkspace({ settings: workspace }), team: async () => teamFrom(makeSeedTeam()) };
  const { plan = makeTeamPlan(), settings: shared } = kept;
  const plans = { last: () => Promise.resolve({ plan, notes: [] }) };
  const settings = { read: async () => (shared === undefined ? null : { settings: shared, version: 1 }) };
  return readPeople(
    { plans, copy, settings },
    askerWith(rightsTo(access, chartPersonOf(copy, await copy.team(), email), plan), email),
  );
}

/** Each person's id with the notes of their days away. */
async function notesRead(access: Access, email: string | null): Promise<unknown[]> {
  const people = await readBy(access, email);
  return people.map(({ id, timeOff }) => [id, timeOff?.map((away) => away.note)]);
}

/** Dana with why she is away, as she reads herself and the owner does. */
function makeDanaRead(): Readonly<Record<string, unknown>> {
  const timeOff = [{ from: '2026-12-07', to: '2026-12-08', hours: null, note: 'Dana - sick' }];
  return { ...{ id: 'dev-1', name: 'Dana Developer', weekHours: 30 }, email: makeEmail(), timeOff };
}

test('the owner reads everyone on the plan: id, name, weekly hours, email (null when unknown) and time off', async () => {
  assert.deepEqual(await readBy(ROLE_TEMPLATES.owner, null), [
    makeDanaRead(),
    {
      ...{ id: 'pm-1', name: 'Pat', weekHours: 40, email: null },
      timeOff: [{ from: '2026-12-09', to: '2026-12-09', hours: 2, note: 'Pat - dentist' }],
    },
    { id: 'dev-9', name: 'Lee', weekHours: 40, email: null, timeOff: [] },
  ]);
});

test('#423 AC5: without the people, load and time off areas only what the plan carries is read, and one’s own email and days', async () => {
  assert.deepEqual(await readBy(makeAreas({ people: 'none', load: 'none', timeOff: 'none' }), makeEmail()), [
    makeDanaRead(),
    { id: 'pm-1', name: 'Pat', weekHours: 40 },
    { id: 'dev-9', name: 'Lee', weekHours: 40 },
  ]);
});

test('a colleague reads that somebody is away, never why, and why for their own days', async () => {
  const [colleague] = await readBy(makeAreas(), makeEmail('lee'));
  assert.deepEqual(colleague?.timeOff, [{ from: '2026-12-07', to: '2026-12-08', hours: null }]);
  assert.deepEqual(
    [await notesRead(makeAreas(), makeEmail()), await notesRead(makeAreas(), null)],
    [
      [
        ['dev-1', ['Dana - sick']],
        ['pm-1', [undefined]],
        ['dev-9', []],
      ],
      [
        ['dev-1', [undefined]],
        ['pm-1', ['Pat - dentist']],
        ['dev-9', []],
      ],
    ],
  );
});

test('one who may edit time off reads why everyone is away', async () => {
  assert.deepEqual(await notesRead(makeAreas({ timeOff: 'edit' }), makeEmail('lee')), [
    ['dev-1', ['Dana - sick']],
    ['pm-1', ['Pat - dentist']],
    ['dev-9', []],
  ]);
});

/** The team's plan, Dana with 24 days of leave a year, two hours of one taken on 7 Dec 2026 and a week asked for; Lee with none set. */
function makeLeavePlan(): GanttPlan {
  const plan = makeTeamPlan();
  const leave = new Map([
    ['dev-1', { days: 24 }],
    ['dev-9', null],
  ]);
  const part = makeKeptTimeOff({ from: '2026-12-07', to: '2026-12-07', hours: 2, state: 'approved' });
  const week = makeKeptTimeOff({ id: 'TO-9', from: '2026-12-14', to: '2026-12-18', hours: null, state: 'asked' });
  const people = plan.people.map((one) => ({
    ...one,
    ...(leave.has(one.id) ? { leave: leave.get(one.id) ?? null } : {}),
  }));
  return { ...plan, people, timeOff: [part, week] };
}

/** Each person's id with their leave as it is read. */
async function leaveRead(access: Access, email: string): Promise<unknown[]> {
  const people = await readBy(access, email, { plan: makeLeavePlan() });
  return people.map(({ id, leave }) => [id, leave]);
}

test('#426 AC1 AC6: one who edits time off reads what is left of everyone’s leave, a person of their own, a colleague of nobody’s', async () => {
  assert.deepEqual(await leaveRead(makeAreas({ timeOff: 'edit' }), makeEmail('lee')), [
    ['dev-1', [{ year: 2026, days: 24, used: 0.33, waiting: 5, left: 23.67 }]],
    ['pm-1', undefined],
    ['dev-9', []],
  ]);
  assert.deepEqual(await leaveRead(makeAreas(), makeEmail()), [
    ['dev-1', [{ year: 2026, days: 24, used: 0.33, waiting: 5, left: 23.67 }]],
    ['pm-1', undefined],
    ['dev-9', undefined],
  ]);
  assert.deepEqual(
    await leaveRead(makeAreas(), makeEmail('lee')),
    ['dev-1', 'pm-1', 'dev-9'].map((id) => [id, undefined]),
  );
});

test('#426 AC2: a part of a day takes its part of the hours a month Settings gives the person', async () => {
  const settings = { people: { 'dev-1': { hours: 92 } } };
  const [dana] = await readBy(ROLE_TEMPLATES.owner, null, { plan: makeLeavePlan(), settings });
  assert.deepEqual(dana?.leave, [{ year: 2026, days: 24, used: 0.5, waiting: 5, left: 23.5 }]);
});

test('one limited to a project reads the people its records name, and themselves', async () => {
  const ids = async (person: string): Promise<string[]> => {
    const people = await readBy({ ...makeAreas(), projects: ['site'] }, makeEmail(person));
    return people.map(({ id }) => id);
  };
  assert.deepEqual([await ids('dana'), await ids('pat'), await ids('lee')], [['dev-1'], ['dev-1', 'pm-1'], ['dev-1']]);
});

test('the hours a month Settings gives a person are read beside their week, by who sees the load and by themselves', async () => {
  const settings = { people: { 'dev-1': { hours: 80 } } };
  const read = async (access: Access, person: string): Promise<unknown[]> => {
    const people = await readBy(access, makeEmail(person), { settings });
    return people.map(({ id, weekHours, monthHours }) => [id, weekHours, monthHours]);
  };
  const told = [
    ['dev-1', 30, 80],
    ['pm-1', 40, undefined],
    ['dev-9', 40, undefined],
  ];
  assert.deepEqual(await read(makeAreas({ load: 'view' }), 'lee'), told);
  assert.deepEqual(await read(makeAreas({ load: 'none' }), 'dana'), told);
  assert.deepEqual(await read(makeAreas({ load: 'none' }), 'lee'), [['dev-1', 30, undefined], ...told.slice(1)]);
});
