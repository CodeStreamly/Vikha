// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which tasks a plan is sent with: whole, by their dates and name alone, or not at all.
 *
 * @remarks
 * A task is whole where the plan or everybody's tasks are open on its project, and so is one's own where they are not.
 * Of any other the milestones, what a whole task stands under and what a payment sent, or told by its day alone, stands
 * on, ongoing work and an invoice too, go by ten fields and where they stand: a payment's day is counted from them. Any
 * other invoice task is whole or not there: it leaves only with the payments.
 *
 * @security every plan sent - what is left out of a task says nothing of itself: its person, its hours and its history
 *   read as those of a task that has none
 */
import { taskPlacesOf, type GanttItem, type GanttPlan, type PayDay, type TaskPlaces } from '@vikha/domain';
import type { Rights } from './rights.ts';
import { toldInProjects } from './seenHistory.ts';
import { withLinksSeen, type StoodIn } from './seenLinks.ts';
import { withTasks } from './seenTasks.ts';

/** What tells how much of a task is sent. */
export type Placed = Pick<GanttItem, 'project' | 'assignee' | 'invoice'>;

/** Whether the work of the project is open to them, whoever does it; of none, of every project. */
export function isWorkOpen(rights: Rights, project: string | null): boolean {
  return rights.may('plan', 'see', project) || rights.mayOthers('tasks', 'see', project);
}

/** Whether the task is theirs, on a project where they see their own. */
function isOwnOpen(rights: Rights, { project, assignee }: Pick<Placed, 'project' | 'assignee'>): boolean {
  return assignee !== null && assignee === rights.person && rights.may('tasks', 'see', project);
}

/** Whether the task is an invoice's of a project whose payments are closed to them. */
function isInvoiceClosed(rights: Rights, { project, invoice }: Pick<Placed, 'project' | 'invoice'>): boolean {
  return invoice === true && !rights.may('payments', 'see', project);
}

/** Whether somebody is sent the task whole. */
export function isItemWhole(rights: Rights, item: Placed): boolean {
  if (item.project === null || isInvoiceClosed(rights, item)) return false;
  return isWorkOpen(rights, item.project) || isOwnOpen(rights, item);
}

/** Whether somebody is sent every task of every project whole, those still to come too. */
export function isEveryTaskWhole(rights: Rights): boolean {
  return isWorkOpen(rights, null) && rights.sees(null) && rights.may('payments', 'see', null);
}

/**
 * Whether somebody would be sent a task that is gone, were it still where it stood: a milestone of a project they see,
 * and any other task where everybody's work is open, since whose it was is not kept.
 */
function wouldBeSent(rights: Rights, { type, project }: StoodIn): boolean {
  return type === 'epic' ? rights.sees(project) : isWorkOpen(rights, project);
}

/** The task by its name, its dates and where it stands; ongoing work is marked so, being no milestone. */
function stoneOf(item: GanttItem): GanttItem {
  const { key, type, title, project, parent, epic, start, due, cat, status, began, closed } = item;
  const none: never[] = [];
  const nothing = {
    assignee: null,
    estimate: null,
    spent: null,
    blocks: none,
    created: null,
    history: none,
    labels: null,
  };
  const told = { key, type, title, project, parent, epic, start, due, cat, status, began, closed, ...nothing };
  return item.loe === true ? { ...told, loe: true } : told;
}

/** The fields a task not sent whole still says ({@link stoneOf}), but that it is ongoing work. */
const STILL_SAID: ReadonlySet<string> = new Set<keyof GanttItem>([
  'key',
  'type',
  'title',
  'project',
  'parent',
  'epic',
  'start',
  'due',
  'cat',
  'status',
  'began',
  'closed',
]);

/**
 * Whether somebody is sent this field of a task kept in Vikha, by the task as they are sent it: one not sent whole has
 * no status of the workspace's lists, and any field it does not say reads on it as one with nothing in it.
 */
export function isFieldSent({ state }: Pick<GanttItem, 'state'>, field: keyof GanttItem): boolean {
  return state !== undefined || STILL_SAID.has(field);
}

/** The keys of what these tasks stand under, up to the top. */
function keysAbove(items: readonly GanttItem[], whole: readonly GanttItem[]): Set<string> {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const above = new Set<string>();
  const climb = ({ parent, epic }: GanttItem): void => {
    for (const key of [parent, epic]) {
      const over = key === null || above.has(key) ? undefined : byKey.get(key);
      if (over === undefined) continue;
      above.add(over.key);
      climb(over);
    }
  };
  whole.forEach(climb);
  return above;
}

/** The keys of what the payments somebody is told of stand on: whole, or by their day alone with the acceptance. */
function keysPaid({ payments = [], payDays = [] }: GanttPlan, rights: Rights): ReadonlySet<string | null> {
  const isTold = ({ project }: Pick<PayDay, 'project'>): boolean =>
    rights.may('payments', 'see', project) || rights.may('acceptance', 'see', project);
  return new Set([...payments, ...payDays].filter(isTold).map(({ epic }) => epic));
}

/** Whether a task not sent whole is still named: over one that is, a milestone, or what a payment they see stands on. */
function isNamed(
  rights: Rights,
  item: GanttItem,
  { above, paid }: Readonly<Record<'above' | 'paid', ReadonlySet<string | null>>>,
): boolean {
  if (!rights.sees(item.project) || isInvoiceClosed(rights, item)) return false;
  const isStone = above.has(item.key) || (item.type === 'epic' && item.loe !== true);
  return paid.has(item.key) || (isStone && item.invoice !== true);
}

/**
 * The hours somebody is sent: every one of a project whose costs are open, and their own, on a task they are not sent too.
 *
 * @remarks
 * Of a task they are sent, everybody's where the plan or the tasks are open. Of an invoice they are not sent no hours
 * tell but by the costs.
 * @knownIssue scope - somebody's week counts none of their hours on projects closed to the reader, and does not say so (#439)
 */
function hoursOpen(
  { worklogs, items, places }: Pick<GanttPlan, 'worklogs' | 'items'> & { readonly places: TaskPlaces },
  sent: ReadonlySet<string>,
  rights: Rights,
): GanttPlan['worklogs'] {
  const invoices = new Set(items.filter(({ invoice }) => invoice === true).map(({ key }) => key));
  return worklogs.filter(({ key, person }) => {
    const [project, isInvoice] = [places.get(key) ?? null, invoices.has(key)];
    if (rights.may('costs', 'see', project)) return true;
    const isOwn = person === rights.person;
    if (sent.has(key)) return isOwn || isWorkOpen(rights, project);
    return isOwn && !isInvoice && rights.sees(project);
  });
}

/**
 * The plan with the tasks somebody is sent, each as far as it is, naming no other task and no project not seen.
 *
 * @remarks
 * Where the tasks stand that hours were logged on is told beside a plan already cut of some of them.
 */
export function withItemsSeen(
  plan: GanttPlan,
  rights: Rights,
  places: TaskPlaces = taskPlacesOf(plan.items),
): GanttPlan {
  const whole = plan.items.filter((item) => isItemWhole(rights, item));
  const wholeKeys = new Set(whole.map(({ key }) => key));
  const { isKeptWithin } = rights;
  const told = { whole: wholeKeys, wouldBeSent: (stood: StoodIn) => wouldBeSent(rights, stood), isKeptWithin };
  if (isEveryTaskWhole(rights)) return withLinksSeen(plan, plan, told);
  const above = keysAbove(plan.items, whole);
  const paid = keysPaid(plan, rights);
  const items = plan.items.flatMap((item) => {
    if (wholeKeys.has(item.key)) return item;
    return isNamed(rights, item, { above, paid }) ? stoneOf(item) : [];
  });
  const seen = withTasks(
    plan,
    toldInProjects(items, (project) => rights.sees(project)),
  );
  const linked = withLinksSeen(plan, seen, told);
  return { ...linked, worklogs: hoursOpen({ ...plan, places }, new Set(items.map(({ key }) => key)), rights) };
}
