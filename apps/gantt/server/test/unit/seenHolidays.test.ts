// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who is sent the public holidays (#425): each country's list to whoever sees people, the load or the settings, edits
 * time off (#426), or is a person of the plan; a client only the days the workspace itself is off; an agent the lists of
 * the countries in use.
 */
import assert from 'node:assert/strict';
import { NO_HOLIDAYS, type GanttPlan, type PublicHolidays, type WorkspaceHolidays } from '@vikha/domain';
import { test } from 'vitest';
import { leftToAct } from '../../src/application/planReading.ts';
import { withRecords } from '../../src/application/planRecords.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { makeCountry, makeKeptCard, MemoryCards } from '../cards.ts';
import { makeEmptyPlan, makePeopleAway, makeViewer } from '../planning.ts';
import { MemoryPayments } from '../support.ts';
import { makeWorkspaceHolidays } from '../workspaces.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** The plan of a workspace in Poland on 3 Dec 2026, Dana on it from Germany; `said` changes what it says of holidays. */
async function planned(said: Partial<WorkspaceHolidays> = {}): Promise<GanttPlan> {
  const cards = new MemoryCards(makeKeptCard({ person: 'dana', countries: [makeCountry({ country: 'DE' })] }));
  const sources = { payments: new MemoryPayments(), cards, holidays: makeWorkspaceHolidays(said) };
  return (await withRecords(makeEmptyPlan(makePeopleAway(['dana'])), sources, (project) => project)).plan;
}

/** The public holidays sent to one with this access. */
async function sentTo(access: Access, person: string | null = null): Promise<PublicHolidays | undefined> {
  return planSeen(await planned(), makeViewer({ ...access, projects: 'all' }, person)).holidays;
}

/** A client's rights with a view of this area too. */
function clientWith(...areas: (keyof Access['areas'])[]): Access {
  const { client } = ROLE_TEMPLATES;
  return { ...client, areas: { ...client.areas, ...Object.fromEntries(areas.map((area) => [area, 'view'])) } };
}

test('AC1 AC3: the plan holds each country’s list with the workspace’s country and what it changed', async () => {
  const { lists, ...said } = (await planned()).holidays ?? { lists: {} };
  assert.deepEqual([said, Object.keys(lists)], [makeWorkspaceHolidays(), ['UA', 'PL', 'DE', 'GB', 'US']]);
});

test('whoever sees people, the load or the settings, or edits time off, and a person of the plan, is sent them whole', async () => {
  const whole = (await planned()).holidays;
  const { areas } = ROLE_TEMPLATES.client;
  const sent = await Promise.all([
    ...[ROLE_TEMPLATES.owner, ROLE_TEMPLATES.manager, ROLE_TEMPLATES.member, ROLE_TEMPLATES.finance].map((access) =>
      sentTo(access),
    ),
    ...[clientWith('people'), clientWith('load'), clientWith('settings')].map((access) => sentTo(access)),
    sentTo({ ...ROLE_TEMPLATES.client, areas: { ...areas, timeOff: 'edit' } }),
    sentTo(ROLE_TEMPLATES.client, 'dana'),
  ]);
  assert.deepEqual(
    sent,
    Array.from(sent, () => whole),
  );
});

test('a client is sent only the days the workspace itself is off, with nothing said of any country', async () => {
  const sent = await sentTo(clientWith('money', 'timeOff'));
  const winter = sent?.own.filter(({ date }) => date > '2026-12-20' && date < '2027-02-01');
  assert.deepEqual(
    { ...sent, own: winter },
    {
      ...{ country: 'none', lists: {}, off: [] },
      own: [
        { date: '2026-12-24', name: 'Christmas Eve' },
        { date: '2026-12-25', name: 'Christmas Day' },
        { date: '2026-12-26', name: 'Second Day of Christmas' },
        { date: '2027-01-01', name: "New Year's Day" },
        { date: '2027-01-02', name: 'Bridge day' },
      ],
    },
  );
});

test('a client is sent the days in order, one the workspace added itself in place of the listed one', async () => {
  const own = [
    { date: '2026-12-23', name: 'Office closed' },
    { date: '2027-01-06', name: 'Winter break' },
  ];
  const { holidays } = planSeen(
    await planned({ off: [], own }),
    makeViewer({ ...ROLE_TEMPLATES.client, projects: 'all' }),
  );
  assert.deepEqual(
    holidays?.own
      .filter(({ date }) => date > '2026-12-20' && date < '2027-02-01')
      .map(({ date, name }) => [date, name]),
    [
      ['2026-12-23', 'Office closed'],
      ['2026-12-24', 'Christmas Eve'],
      ['2026-12-25', 'Christmas Day'],
      ['2026-12-26', 'Second Day of Christmas'],
      ['2027-01-01', "New Year's Day"],
      ['2027-01-06', 'Winter break'],
    ],
  );
});

test('an agent reads the lists only of the countries the workspace and its people have', async () => {
  const plan = await planned();
  const { holidays } = leftToAct({ plan, notes: [], problems: [] }).plan;
  assert.deepEqual([Object.keys(holidays?.lists ?? {}), holidays?.own], [['PL', 'DE'], plan.holidays?.own]);
});

test('a workspace of no country is off, for a client, only on the days it added itself', async () => {
  const plan = await planned({ country: NO_HOLIDAYS });
  const { holidays } = planSeen(plan, makeViewer({ ...ROLE_TEMPLATES.client, projects: 'all' }));
  assert.deepEqual(holidays, { country: NO_HOLIDAYS, lists: {}, off: [], own: makeWorkspaceHolidays().own });
});

test('a plan with no public holidays reaches an agent with none', () => {
  const plan = makeEmptyPlan();
  assert.equal(leftToAct({ plan, notes: [], problems: [] }).plan.holidays, undefined);
});
