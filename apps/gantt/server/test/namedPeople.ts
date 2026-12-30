// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of a plan whose histories name people no other record names: Lee (`dev-9`) and Kim (`dev-8`), off the
 * workspace's team of Dana (`dev-1`) and Pat (`pm-1`), who each hold only an invoice task of the site.
 */
import type { GanttPerson, GanttPlan } from '@vikha/domain';
import { withCard } from '../src/domain/keepingCards.ts';
import { makeCountry, makeKeptCard, makeWeek } from './cards.ts';
import { makeEmptyPlan, makeMilestone, makePeopleAway } from './planning.ts';
import { makeKeptTimeOff, makeTimeOffChange } from './timeOff.ts';
import { type Access, ROLE_TEMPLATES } from './setAreas.ts';

/** The workspace's own people. */
export const TEAM = ['dev-1', 'pm-1'];

/** A plan of the site and the app where Lee and Kim each hold an invoice task of the site. */
export function makePeoplePlan(over: Partial<GanttPlan> = {}): GanttPlan {
  return makeEmptyPlan({
    people: makePeopleAway([...TEAM, 'dev-9', 'dev-8']).people,
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: ['dev-9', 'dev-8'].map((assignee) => makeMilestone({ key: `AC-${assignee}`, assignee, invoice: true })),
    ...over,
  });
}

/** The time off of this person, approved by that one. */
export function makeApproved(person: string, by: string): GanttPlan['timeOff'][number] {
  const log = [{ ...makeTimeOffChange('timeOff.approve', { by }), at: '2026-12-03T14:05' }];
  return makeKeptTimeOff({ id: `of ${person}`, person, state: 'approved', by, log });
}

/** A member with these projects open and these areas changed. */
export function makeMemberAccess(projects: Access['projects'], areas: Partial<Access['areas']> = {}): Access {
  return { projects, areas: { ...ROLE_TEMPLATES.member.areas, ...areas } };
}

/** Lee as a history's author is sent: who they are, with the weekly hours of anyone nothing is known of, and that it is all. */
export function makeLeeByName(): GanttPerson {
  return { id: 'dev-9', name: 'Person dev-9', short: 'P', norm: 40, nameOnly: true };
}

/** The app's rights over time off, with no money. */
export const DECIDING = makeMemberAccess(['app'], { timeOff: 'edit' });

/** The plan where Pat holds a task of the app and Lee approved Pat's time off; Lee's own leave was declined by Kim. */
export function makeDecidedPlan(): GanttPlan {
  const plan = makePeoplePlan();
  const card = makeKeptCard({ person: 'dev-9', weeks: [makeWeek()], countries: [makeCountry()], leave: { days: 20 } });
  const ill = makeKeptTimeOff({
    id: 'ill',
    person: 'dev-9',
    kind: 'sick',
    note: 'Flu',
    state: 'declined',
    by: 'dev-8',
  });
  const log = [{ ...makeTimeOffChange('timeOff.decline', { by: 'dev-8' }), at: '2026-12-03T14:05' }];
  return {
    ...plan,
    projects: plan.projects.map((one) => (one.id === 'app' ? { ...one, team: ['pm-1'] } : one)),
    people: plan.people.map((one) =>
      one.id === 'dev-9' ? { ...withCard(one, card), norm: 25, picture: '/lee.png' } : one,
    ),
    items: [...plan.items, makeMilestone({ project: 'app', assignee: 'pm-1' })],
    timeOff: [makeApproved('pm-1', 'dev-9'), { ...ill, log }],
  };
}
