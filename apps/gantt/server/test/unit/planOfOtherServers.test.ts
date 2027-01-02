// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan a server drew has what was saved through any other server of the workspace: it is drawn anew once a change was
 * told since it was drawn, and only then.
 */
import assert from 'node:assert/strict';
import type { GanttPlan } from '@vikha/domain';
import { test } from 'vitest';
import type { CalendarSources } from '../../src/application/calendarReading.ts';
import { makeCalendarSources, MemoryCalendar, readAt } from '../calendars.ts';
import { makeTimeOff } from '../factories.ts';
import { HeldByMany, keeping, type Save } from '../heldByMany.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeHarbor } from '../ownProjects.ts';
import { MemoryPayments } from '../support.ts';
import { MemoryTimeOff } from '../timeOff.ts';
import { BY_ITSELF } from '../../src/application/author.ts';

/** The tasks of the plan kept in Vikha. */
const ownOf = ({ items }: GanttPlan): GanttPlan['items'] => items.filter(({ key }) => key.startsWith('ACME-'));

/** A save made through one server: what it is of, the save, what of a plan tells it, and that before and after it. */
interface Saved {
  readonly of: string;
  readonly save: Save;
  readonly shown: (plan: GanttPlan) => unknown;
  readonly was: unknown;
  readonly is: unknown;
}

/** Call the usual task's status or type by this name. */
function renameIn(list: 'statuses' | 'types', id: string, name: string): Save {
  return ({ work }) => {
    const renamed = { [list]: work.lists[list].map((entry) => (entry.id === id ? { ...entry, name } : entry)) };
    work.lists = { ...work.lists, ...renamed };
  };
}

/** One save of each kind the plan is drawn from. */
const SAVES: readonly Saved[] = [
  {
    ...{ of: 'a task', save: keeping('ACME-2') },
    ...{ shown: (plan) => ownOf(plan).map(({ key }) => key), was: ['ACME-1'], is: ['ACME-1', 'ACME-2'] },
  },
  {
    ...{ of: 'a comment', save: keeping('ACME-1', 'Agreed') },
    ...{ shown: (plan) => ownOf(plan)[0]?.comments?.map(({ text }) => text), was: [], is: ['Agreed'] },
  },
  {
    of: 'a project',
    save: ({ projects }) => {
      projects.known = [...projects.known, makeHarbor({ id: 'pier', name: 'Pier' })];
    },
    ...{ shown: ({ projects }) => projects.filter(({ id }) => id === 'pier').map(({ name }) => name) },
    ...{ was: [], is: ['Pier'] },
  },
  {
    ...{ of: 'a status', save: renameIn('statuses', 'todo', 'Next') },
    ...{ shown: (plan) => ownOf(plan)[0]?.statusName, was: null, is: 'Next' },
  },
  {
    ...{ of: 'a type', save: renameIn('types', 'task', 'Job') },
    ...{ shown: (plan) => ownOf(plan)[0]?.kindName, was: null, is: 'Job' },
  },
];

test.for(SAVES)('AC1: $of saved through one server is on the plan of another at its next read', async (saved) => {
  const held = new HeldByMany();
  const [server, other] = [held.server(), held.server()];
  const before = saved.shown((await server.last()).plan);
  await other.rebuiltAfter(() => held.told(saved.save), BY_ITSELF.heldStill);
  assert.deepEqual([before, saved.shown((await server.last()).plan)], [saved.was, saved.is]);
});

test('AC1: the tasks and the projects a change is made of are as another server saved them too', async () => {
  const held = new HeldByMany();
  const [server, other] = [held.server(), held.server()];
  const harbors = async (): Promise<number> => {
    const { items = [] } = await server.ground();
    return items.filter(({ project }) => project === 'harbor').length;
  };
  const before = await harbors();
  await other.rebuiltAfter(() => held.told(keeping('ACME-2')), BY_ITSELF.heldStill);
  assert.deepEqual([before, await harbors()], [1, 2]);
});

test('AC2: with nothing saved since the plan was drawn it is read without its sources, and drawn once for a save', async () => {
  const held = new HeldByMany();
  const server = held.server();
  const readsAfter = async (): Promise<number> => {
    await server.last();
    await server.ground();
    await server.last();
    return held.reads;
  };
  const untouched = await readsAfter();
  await held.told();
  assert.deepEqual([untouched, await readsAfter()], [1, 2]);
});

test('AC2: a server that saved itself drew the plan with its save, and does not draw it again to read it', async () => {
  const held = new HeldByMany();
  const server = held.server();
  await server.last();
  await server.rebuiltAfter(() => held.told(keeping('ACME-2')), BY_ITSELF.heldStill);
  const drawn = held.reads;
  const { plan } = await server.last();
  assert.deepEqual([drawn, held.reads, ownOf(plan).length], [2, 2, 2]);
});

test('AC1: a change told while the plan was being drawn is on it at the next read', async () => {
  const held = new HeldByMany();
  const server = held.server();
  held.meanwhile = () => {
    held.meanwhile = () => undefined;
    void held.told(keeping('ACME-2'));
  };
  const missed = ownOf((await server.last()).plan).length;
  assert.deepEqual([missed, ownOf((await server.last()).plan).length], [1, 2]);
});

test('a number that cannot be asked fails the read, the plan drawn before is not shown in its place', async () => {
  let isAway = false;
  const lastChange = (): Promise<number> =>
    isAway ? Promise.reject(new Error('the database is away')) : Promise.resolve(1);
  const server = new HeldByMany().server({ lastChange });
  await server.last();
  isAway = true;
  await assert.rejects(server.last(), /^Error: the database is away$/u);
});

/** Dana's days, put into the team's calendar after it was first read. */
const DAYS = makeTimeOff({ first: '2026-12-07', last: '2026-12-09' });

/** The team's calendar, read once while it held nothing. */
async function readEmpty(): Promise<CalendarSources & { readonly calendar: MemoryCalendar }> {
  const calendar = new MemoryCalendar();
  const from = makeCalendarSources(calendar, new MemoryTimeOff());
  await from.taken.take(calendar.key, [], readAt('2026-12-03T14:00'));
  return { ...from, calendar };
}

/** The first day of each time off that came from the calendar, and how many lines its history has. */
const cameFrom = async ({ timeOff }: CalendarSources): Promise<(readonly [string, number])[]> =>
  (await timeOff.all()).map(({ from, log }) => [from, log.length]);

test('a plan drawn for a change told elsewhere takes no earlier reading of the calendar in over a later one', async () => {
  const [held, calendar] = [new HeldByMany(), await readEmpty()];
  const [server, other] = [held.server({ calendar }), held.server({ calendar })];
  calendar.calendar.holds = [DAYS];
  await server.last();
  calendar.calendar.holds = [{ ...DAYS, first: '2026-12-08' }];
  await other.last();
  await held.told();
  await server.last();
  assert.deepEqual([held.reads, await cameFrom(calendar)], [3, [['2026-12-08', 2]]]);
});

test('a plan drawn for the first pull, made elsewhere, takes in what the calendar held of the people it named', async () => {
  const [held, calendar, first] = [
    new HeldByMany(),
    makeCalendarSources(new MemoryCalendar(DAYS)),
    { pull: 0, at: '' },
  ];
  const { tasks } = makePlanSources(new MemoryPayments());
  const said = {
    pullState: () => Promise.resolve({ source: 'Board', failure: null }),
    ...{ pulledAt: () => Promise.resolve(first.at), standing: () => Promise.resolve(first.pull) },
  };
  const server = held.server({ calendar, tasks: { ...tasks, ...said } });
  await server.last();
  const before = await cameFrom(calendar);
  Object.assign(first, { pull: 1, at: '2026-12-03T14:05' });
  await server.last();
  assert.deepEqual([before, await cameFrom(calendar)], [[], [['2026-12-07', 1]]]);
});
