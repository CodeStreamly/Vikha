// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What our database keeps of a plan put into it: the payments, the procurements, what was decided about its problems,
 * the time off kept in Vikha, its people's cards, what they chose to be known by, the public holidays and its tasks'
 * statuses and types.
 */
import { USUAL_WORK, type GanttPlan, type WorkspaceHolidays } from '@vikha/domain';
import { byKeys } from '../domain/days.ts';
import { PAYMENTS_NOTE, place } from '../domain/placing.ts';
import { holidayLists } from '../domain/publicHolidays.ts';
import { withProfiles } from '../domain/profile.ts';
import { withCard } from '../domain/keepingCards.ts';
import type { Built } from '../domain/seen.ts';
import { keysNow, marksNow, problemKeptNow } from '../domain/keysNow.ts';
import { costShown, paymentMoved, type CalledNow } from '../domain/stored.ts';
import type { DecisionsStore } from './decisionPorts.ts';
import type { CardsStore, CostsStore, PaymentsStore, TimeOffStore, WorkStore } from './ports.ts';
import type { ProfilesService } from './profiles.ts';

/** Where the records are read. */
export interface RecordSources {
  readonly payments: PaymentsStore;
  readonly costs?: CostsStore | null;
  /** What was decided about the problems; without it every problem found is listed. */
  readonly decisions?: DecisionsStore | null;
  /** The time off kept in Vikha; without it only the days the team's list marks away are known. */
  readonly timeOff?: TimeOffStore | null;
  /** The people's cards; without it nobody has one. */
  readonly cards?: CardsStore | null;
  /** What people chose to be known by; without it everybody is as the tracker and the team name them. */
  readonly profiles?: Pick<ProfilesService, 'chosen'> | null;
  /** What the workspace says of public holidays; without it nobody has any. */
  readonly holidays?: WorkspaceHolidays | null;
  /** The statuses and types of the workspace's tasks; without it, in a copy that holds none, those one starts with. */
  readonly work?: WorkStore | null;
}

/** The project of the plan a record kept under this one is of now. */
type ProjectNow = (kept: string | null) => string | null;

/** What was decided about the plan's problems, each about the project and the task as they are now; nothing without a store. */
async function decidedIn(
  { decisions }: RecordSources,
  { project, key }: CalledNow,
): Promise<Pick<GanttPlan, 'checks' | 'dismissed' | 'marks'>> {
  if (!decisions) return {};
  const { checks, dismissed, marks } = await decisions.all();
  return {
    checks: checks.map((check) => ({ ...check, project: project(check.project) })),
    dismissed: dismissed.map((problem) => problemKeptNow({ ...problem, project: project(problem.project) }, key)),
    marks: marksNow(marks, key),
  };
}

/** The people the plan is built with, each as they chose to be known, with their card, their weeks and countries. */
async function peopleKnown({ profiles, cards }: RecordSources, built: GanttPlan): Promise<GanttPlan['people']> {
  const people = profiles ? withProfiles(built.people, await profiles.chosen()) : built.people;
  const kept = new Map(((await cards?.all()) ?? []).map((card) => [card.person, card]));
  return people.map((person) => {
    const card = kept.get(person.id);
    return card === undefined ? person : withCard(person, card);
  });
}

/**
 * The days away the plan is built with, and the time off kept in Vikha of its people, by the first day and the person;
 * what an earlier reading put in is read again.
 */
async function timeOffNow({ timeOff: store }: RecordSources, built: GanttPlan): Promise<GanttPlan['timeOff']> {
  if (!store) return built.timeOff;
  const people = new Set(built.people.map(({ id }) => id));
  const kept = (await store.all()).filter(({ person }) => people.has(person));
  const read = built.timeOff.filter(({ id }) => id === undefined);
  return [...read, ...kept].sort(byKeys((away) => [away.from, away.person]));
}

/**
 * The built plan with the records as they are kept now, in place of those it held, and the notes about its payments; its
 * people are to be as the tracker and the team name them, since a choice taken back leaves nothing to undo it by.
 */
export async function withRecords(built: GanttPlan, sources: RecordSources, now: ProjectNow): Promise<Built> {
  const { costs: store, payments } = sources;
  const called = { project: now, key: keysNow(built.items) };
  const people = await peopleKnown(sources, built);
  const timeOff = await timeOffNow(sources, built);
  const work = (await sources.work?.read()) ?? USUAL_WORK;
  const plan: GanttPlan = { ...built, people, timeOff, work, ...(await decidedIn(sources, called)) };
  delete plan.costs;
  delete plan.payments;
  delete plan.unplaced;
  delete plan.finance;
  delete plan.paymentsAsOf;
  if (sources.holidays) plan.holidays = { ...sources.holidays, lists: holidayLists(plan.today) };
  if (store) plan.costs = (await store.all()).map((cost) => costShown({ ...cost, project: now(cost.project) }));
  const finance = await payments.finance();
  if (finance === null) return { plan, notes: [`${PAYMENTS_NOTE}none imported yet; the chart shows no payments`] };
  const stored = (await payments.all()).map((payment) => paymentMoved(payment, called));
  const got = place(stored, finance, plan);
  const told = new Set([...got.payments, ...got.unplaced].map(({ id }) => id));
  const logs = stored.flatMap(({ id, log }) => (told.has(id) ? log : []));
  const stamps = [finance.since, ...logs.map(({ at }) => at)];
  const asOf = stamps.toSorted().reduceRight((latest) => latest);
  const withPayments: GanttPlan = { ...plan, payments: got.payments, finance: got.finance, paymentsAsOf: asOf };
  if (got.unplaced.length > 0) withPayments.unplaced = got.unplaced;
  return { plan: withPayments, notes: got.gaps.map((gap) => `${PAYMENTS_NOTE}${gap}`) };
}
