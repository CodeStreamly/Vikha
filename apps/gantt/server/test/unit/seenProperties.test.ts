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
import {
  gives,
  may,
  peopleFor,
  PROJECT_TO_COME,
  seesProjectByRoles,
  type GanttPlan,
  type RoleAct,
  type RoleKind,
  type TaskLink,
} from '@vikha/domain';
import { without } from '../../src/domain/recording.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { planSeen, type Viewer } from '../../src/domain/seen.ts';
import { PROJECTS, someProjects } from '../drawnAccess.ts';
import { PEOPLE, plans } from '../drawnPlans.ts';
import { excepted, heldBy, rightsOf, someTicks, withoutProjects, withoutTicks, type Ticked } from '../drawnRights.ts';

/** Which of the plan's people are the workspace's own. */
const teams = fc.subarray([...PEOPLE]);

/** The person as one who looks at the plan. */
function viewerOf(plan: GanttPlan, one: Ticked, team: readonly string[] = []): Viewer {
  return { rights: rightsOf(plan, one), team: new Set(team) };
}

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

/** Whether the shared rules let the person see this kind there: of no project, or of a task that is not held, everywhere. */
function isOpen(plan: GanttPlan, one: Ticked, kind: RoleKind, whose: string): boolean {
  const places = PROJECTS.some((id) => id === whose) ? [whose] : [...PROJECTS, PROJECT_TO_COME];
  return places.every((project) => may(...heldBy(plan, one), { kind, act: 'see', project }));
}

/** Whether the shared rules let them do this, there when a project is named. */
function isAllowed(plan: GanttPlan, one: Ticked, [kind, act]: readonly [RoleKind, RoleAct], project?: string): boolean {
  return may(...heldBy(plan, one), { kind, act, project });
}

/** Whether what is said of this kind of this project may be sent to the person. */
function isGivenOfProject(plan: GanttPlan, one: Ticked, [whose, kind]: readonly [string, string]): boolean {
  const [space, member] = heldBy(plan, one);
  const isSeen = PROJECTS.every((id) => id !== whose) || seesProjectByRoles(space, member, whose);
  const isDeciding = (['plan', 'payments', 'costs'] as const).some((of) => isAllowed(plan, one, [of, 'change']));
  const isColleague = gives(space, member, { kind: 'people', act: 'see' }).some((row) => row.whose !== 'own');
  const isNamingTold =
    (['see', 'change'] as const).some((act) => isAllowed(plan, one, ['settings', act])) ||
    isAllowed(plan, one, ['plan', 'change'], whose);
  if (kind === 'day')
    return (
      isSeen && (isAllowed(plan, one, ['payments', 'see'], whose) || isAllowed(plan, one, ['acceptance', 'see'], whose))
    );
  const given: Readonly<Record<string, boolean>> = {
    work: isSeen,
    money: isOpen(plan, one, 'payments', whose) || isOpen(plan, one, 'costs', whose),
    naming: isSeen && isNamingTold,
    decided: isSeen && (isDeciding || isColleague),
  };
  return given[kind] ?? false;
}

/** Whether what is said of this kind of this person may be sent to somebody else. */
function isGivenOfPerson(plan: GanttPlan, one: Ticked, [whose, kind]: readonly [string, string]): boolean {
  const reaches = (of: RoleKind, act: 'see' | 'change' | 'decide'): boolean => {
    const people = peopleFor(...heldBy(plan, one), { kind: of, act });
    return people === 'all' || people.includes(whose);
  };
  if (kind === 'away') return reaches('timeOff', 'decide') || reaches('timeOff', 'change');
  return reaches('people', 'see') && (kind === 'card' || reaches('contracts', 'see'));
}

/** Whether the person may be sent what is said of this kind of this project or person. */
function isGiven(plan: GanttPlan, one: Ticked, said: readonly [string, string]): boolean {
  if (PEOPLE.some((id) => id === said[0])) return one.person === said[0] || isGivenOfPerson(plan, one, said);
  return isGivenOfProject(plan, one, said);
}

test.prop([plans, excepted, teams])('a person is sent nothing their rights do not give', (plan, one, team) => {
  const sentNow = saidIn(planSeen(plan, viewerOf(plan, one, team)));
  assert.deepEqual(
    sentNow.filter((said) => !isGiven(plan, one, said)),
    [],
  );
});

test.prop([plans, excepted, teams])(
  'a project a person has no role on is not named to them anywhere in the plan',
  (plan, one, team) => {
    const texts = textsOf(planSeen(plan, viewerOf(plan, one, team)));
    const closed = PROJECTS.filter((id) => !seesProjectByRoles(...heldBy(plan, one), id));
    assert.deepEqual(
      closed.filter((id) => texts.some((text) => text === id || text.includes(`${id}:`))),
      [],
    );
  },
);

test.prop([plans, excepted, teams, someProjects])(
  'one limited to some projects is sent no person but themselves, those named in the rest of it and those open to them',
  (plan, drawn, team, projects) => {
    const one = { ...drawn, projects };
    const viewer = viewerOf(plan, one, team);
    const seen = planSeen(plan, viewer);
    const [cards, away] = [seen.people.map(({ card }) => card), seen.timeOff.map(({ log }) => log)];
    const named = new Set([one.person, ...textsOf({ ...seen, people: cards, timeOff: away })]);
    assert.deepEqual(
      seen.people.filter(({ id }) => viewer.rights.seen !== 'all' && !named.has(id) && !isOpenPerson(plan, one, id)),
      [],
    );
  },
);

test.prop([plans, excepted, teams])(
  'a person is told whose hours only those are whose load is open to them',
  (plan, one, team) => {
    const people = peopleFor(...heldBy(plan, one), { kind: 'load', act: 'see' });
    const told = planSeen(plan, viewerOf(plan, one, team)).worklogs.map(({ person }) => person);
    assert.deepEqual(
      told.filter((id) => !['', one.person].includes(id) && people !== 'all' && !people.includes(id)),
      [],
    );
  },
);

/** Whether the card, the load or the time off of this person is open to the one asking. */
function isOpenPerson(plan: GanttPlan, one: Ticked, id: string): boolean {
  const asks = (['people', 'load', 'timeOff'] as const).map((kind) => ({ kind, act: 'see' as const }));
  const deciding = (['change', 'decide'] as const).map((act) => ({ kind: 'timeOff' as const, act }));
  return [...asks, ...deciding].some((ask) => {
    const people = peopleFor(...heldBy(plan, one), ask);
    return people === 'all' || people.includes(id);
  });
}

/** The names of what a payment's day alone is told in, to one who is not sent the payment. */
const DAY_ALONE = ['payDays', 'trigger', 'after', 'closed', 'amountWhy', 'awaitedSince'];

/** What stands in place of what is not told: a history line's words, the marks that say less is told, a day alone. */
const MARKS = ['money', 'paid', 'nameOnly', 'open', ...DAY_ALONE];
const UNTOLD = ['', 'Payment changed', 'Procurement changed', 'Card changed', ...MARKS];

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

/** What the person would be told as `less` and is not told as they are. */
function gained(
  plan: GanttPlan,
  [one, less]: readonly [Ticked, Ticked],
  team: readonly string[],
  told = sent,
): string[] {
  const known = new Set([...textsOf(told(plan, viewerOf(plan, one, team))), ...UNTOLD]);
  return textsOf(told(plan, viewerOf(plan, less, team))).filter((text) => !known.has(text));
}

test.prop([plans, excepted, teams, someProjects])(
  'taking projects away from a person never gives them more of any project’s records',
  (plan, one, team, taken) => {
    assert.deepEqual(gained(plan, [one, withoutProjects(one, taken)], team, sentOfProjects), []);
  },
);

test.prop([plans, excepted, teams, someTicks])(
  'taking ticks out of a person’s role never widens what they are sent',
  (plan, one, team, taken) => {
    assert.deepEqual(gained(plan, [one, withoutTicks(one, taken)], team), []);
  },
);

/** The plan but for its links and the lines of its histories about them, which have a rule for everybody. */
function withoutLinks(plan: GanttPlan): Omit<GanttPlan, 'links'> {
  const items = plan.items.map((item) => ({ ...item, history: item.history.filter(({ field }) => field !== 'link') }));
  return { ...without(plan, ['links']), items };
}

test.prop([plans, teams])(
  'the owner is sent the whole plan, but for the links to a task that is nowhere',
  (plan, team) => {
    const seen = planSeen(plan, { rights: OWNERS_RIGHTS, team: new Set(team) });
    assert.deepEqual(withoutLinks(seen), withoutLinks(plan));
    const isKept = ({ from, to, tracker }: TaskLink): boolean =>
      [from, to].filter((key) => key === 'gone:work').length < (tracker === true ? 2 : 1);
    assert.deepEqual(seen.links, plan.links.filter(isKept));
  },
);
