// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person is sent of a plan, for every plan, rights and set of opened projects: no word that takes a right they
 * do not have, nothing of a project not opened to them, less when a project or a right is taken away and never more,
 * and the owner the whole plan.
 *
 * @remarks
 * Each text of a drawn plan says whose it is and which right gives it (`test/drawnPlans.ts`).
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { ROLE_TEMPLATES, type Access, type GanttPlan } from '@vikha/domain';
import { planSeen, type Viewer } from '../../src/domain/seen.ts';
import { accesses, areaLevels, lowered, PROJECTS, someProjects, withoutProjects } from '../drawnAccess.ts';
import { PEOPLE, plans } from '../drawnPlans.ts';
import { makeViewer } from '../planning.ts';

/** Anyone who looks: with any rights, one of the plan's people or nobody of it, some of whom are the workspace's own. */
const viewers: fc.Arbitrary<Viewer> = fc
  .tuple(accesses, fc.option(fc.constantFrom(...PEOPLE)), fc.subarray([...PEOPLE]))
  .map(([access, person, team]) => makeViewer(access, person, team));

/** Every text of the value, the names of its fields too. */
function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  const fields: readonly (readonly [string, unknown])[] = Object.entries(value);
  return fields.flatMap(([name, held]) => [...(Array.isArray(value) ? [] : [name]), ...textsOf(held)]);
}

/** Every `whose:kind` the plan says, once each. */
function saidIn(plan: GanttPlan): [string, string][] {
  const said = textsOf(plan).flatMap((text) => text.match(/\b[a-z]+:[a-z]+\b/gu) ?? []);
  return [...new Set(said)].map((one) => {
    const [whose = '', kind = ''] = one.split(':');
    return [whose, kind];
  });
}

/** Whether the project is opened to the one who looks; what is of no project is, and a task not held only with all. */
function isOpened({ access: { projects } }: Viewer, whose: string): boolean {
  return projects === 'all' || whose === 'none' || projects.includes(whose);
}

/** Whether the rights of the one who looks give this kind of thing said of a project opened to them. */
function isGivenOfProject({ access }: Viewer, kind: string): boolean {
  const { people, money, chart, settings } = access.areas;
  const given: Readonly<Record<string, boolean>> = {
    work: true,
    money: money !== 'none',
    naming: settings !== 'none' || chart === 'edit',
    decided: chart !== 'none' && (people !== 'none' || chart === 'edit' || money === 'edit'),
  };
  return given[kind] ?? false;
}

/** Whether the rights of the one who looks give this kind of thing said of a colleague. */
function isGivenOfPerson({ access }: Viewer, kind: string): boolean {
  const { people, money, timeOff } = access.areas;
  if (kind === 'away') return timeOff === 'edit';
  return people !== 'none' && (kind === 'card' || money !== 'none');
}

/** Whether the one who looks may be sent what is said of this kind of this project or person. */
function isGiven(viewer: Viewer, whose: string, kind: string): boolean {
  if (PEOPLE.some((id) => id === whose)) return viewer.person === whose || isGivenOfPerson(viewer, kind);
  return isOpened(viewer, whose) && isGivenOfProject(viewer, kind);
}

test.prop([plans, viewers])('a person is sent nothing their rights do not give', (plan, viewer) => {
  const beyond = saidIn(planSeen(plan, viewer)).filter(([whose, kind]) => !isGiven(viewer, whose, kind));
  assert.deepEqual(beyond, []);
});

test.prop([plans, viewers, someProjects])(
  'a project not opened to a person is not named to them anywhere in the plan',
  (plan, viewer, projects) => {
    const texts = textsOf(planSeen(plan, { ...viewer, access: { ...viewer.access, projects } }));
    const closed = PROJECTS.filter((id) => !projects.includes(id));
    assert.deepEqual(
      closed.filter((id) => texts.some((text) => text === id || text.includes(`${id}:`))),
      [],
    );
  },
);

test.prop([plans, viewers, someProjects])(
  'one limited to some projects is sent no person but themselves and those the rest of what they are sent names',
  (plan, viewer, projects) => {
    const seen = planSeen(plan, { ...viewer, access: { ...viewer.access, projects } });
    const [cards, away] = [seen.people.map(({ card }) => card), seen.timeOff.map(({ log }) => log)];
    const named = new Set([viewer.person, ...textsOf({ ...seen, people: cards, timeOff: away })]);
    assert.deepEqual(
      seen.people.filter(({ id }) => !named.has(id)),
      [],
    );
  },
);

test.prop([plans, viewers])(
  'without the load a person is told whose hours only their own are, and of leave a year only with the time off to edit',
  (plan, viewer) => {
    const { people, worklogs } = planSeen(plan, viewer);
    const { load, timeOff } = viewer.access.areas;
    const told = load === 'none' ? worklogs.map(({ person }) => person) : [];
    const leave = timeOff === 'edit' ? [] : people.filter((one) => one.leave !== undefined).map(({ id }) => id);
    assert.deepEqual(
      [...told, ...leave].filter((id) => id !== '' && id !== viewer.person),
      [],
    );
  },
);

test.prop([plans, viewers])(
  'a colleague’s time off is told only with a look at time off, and only once approved',
  (plan, viewer) => {
    const { timeOff } = viewer.access.areas;
    const others = planSeen(plan, viewer).timeOff.filter(({ person }) => person !== viewer.person);
    const approved = plan.timeOff.filter(({ state }) => state === 'approved').map(({ person }) => person);
    const given: readonly string[] = { none: [], view: approved, edit: PEOPLE }[timeOff];
    assert.deepEqual(
      others.filter(({ person }) => !given.includes(person)),
      [],
    );
  },
);

/** What stands in place of what is not told: a history line's words, and the marks that say less is told. */
const UNTOLD = ['', 'Payment changed', 'Procurement changed', 'Card changed', 'money', 'paid', 'nameOnly'];

/** What the viewer is sent of the plan, but for the days counted from what they see. */
function sent(plan: GanttPlan, viewer: Viewer): Partial<GanttPlan> {
  const seen: Partial<GanttPlan> = { ...planSeen(plan, viewer) };
  delete seen.historyStart;
  delete seen.paymentsAsOf;
  return seen;
}

/** What the viewer is sent of the projects' own records: the tasks, the hours, the money and what was decided. */
function sentOfProjects(plan: GanttPlan, viewer: Viewer): Partial<GanttPlan> {
  return { ...sent(plan, viewer), people: [], timeOff: [] };
}

/** What the viewer would be told with these rights and is not told with their own. */
function gained(plan: GanttPlan, viewer: Viewer, access: Access, told = sent): string[] {
  const known = new Set([...textsOf(told(plan, viewer)), ...UNTOLD]);
  return textsOf(told(plan, { ...viewer, access })).filter((text) => !known.has(text));
}

test.prop([plans, viewers, someProjects])(
  'taking projects away from a person never gives them more of any project’s records',
  (plan, viewer, taken) => {
    assert.deepEqual(gained(plan, viewer, withoutProjects(viewer.access, taken), sentOfProjects), []);
  },
);

test.prop([plans, viewers, areaLevels])(
  'taking rights away from a person never widens what they are sent',
  (plan, viewer, most) => {
    assert.deepEqual(gained(plan, viewer, lowered(viewer.access, most)), []);
  },
);

test.prop([plans, fc.option(fc.constantFrom(...PEOPLE))])('the owner is sent the whole plan', (plan, person) => {
  assert.deepEqual(planSeen(plan, makeViewer(ROLE_TEMPLATES.owner, person)), plan);
});
