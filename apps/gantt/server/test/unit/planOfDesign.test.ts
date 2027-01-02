// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What is sent of any plan to anybody, against the plan the design system's own rules cut for the same role: the page
 * draws what the server sends, so neither may know a right the other does not.
 *
 * @remarks
 * Each record is told by its id and by how much of it is open: `site:work whole` or `site:work named`. Where the server
 * sends less, the title says so, and just that is taken out of the design system's plan. Somebody off the plan is given
 * an id there: without one the design system takes the tasks of nobody for theirs.
 */
import assert from 'node:assert/strict';
import { test } from '@fast-check/vitest';
import type { GanttItem, GanttPlan, TaskChange } from '@vikha/domain';
import { z } from 'zod';
import { without } from '../../src/domain/recording.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { crossed, designed } from '../design.ts';
import { plans as drawn } from '../drawnPlans.ts';
import { heldBy, rightsOf, ticked, type Ticked } from '../drawnRights.ts';

/** Any plan, its tasks standing as a tracker stands them: under epics alone, and an epic under nothing;
 * and no payment billed by a task, since the design system finds a payment by that key too, and here one is another's id. */
const plans = drawn.map((plan) => {
  const epics = new Set(plan.items.flatMap(({ key, type }) => (type === 'epic' ? [key] : [])));
  const over = (item: GanttItem, key: string | null) =>
    item.type !== 'epic' && key !== null && epics.has(key) ? key : null;
  return {
    ...plan,
    payments: (plan.payments ?? []).map((payment) => ({ ...payment, task: null })),
    items: plan.items.map((item) => ({ ...item, parent: over(item, item.parent), epic: over(item, item.epic) })),
  };
});

/** Whether somebody holds this task alone of its project, and it is an invoice one. */
function isBillingAlone({ items }: GanttPlan, { project, assignee, invoice }: GanttItem): boolean {
  const theirs = items.filter((item) => item.project === project && item.assignee === assignee);
  return invoice === true && theirs.every((item) => item.invoice === true);
}

/** Any plan where nobody is on a project by its invoice tasks alone: such a one is told only where the payments are seen. */
const worked = plans.map((plan) => {
  const items = plan.items.map((item) => (isBillingAlone(plan, item) ? { ...item, assignee: null } : item));
  const isAt = (id: string, person: string): boolean =>
    items.some(({ project, assignee }) => project === id && assignee === person);
  const projects = plan.projects.map((one) => ({ ...one, team: one.team.filter((person) => isAt(one.id, person)) }));
  return { ...plan, items, projects };
});

/** The plan the design system cuts for the person, `out`, and what is told of its records. */
const CUT = `const out = NS.GanttReach.plan(input.data, input.member);
  const by = (word, isWhole, less) => word + ' ' + (isWhole ? 'whole' : less);
  const paid = new Set(out.payments.map((p) => p.epic)), of = (key) => input.data.byKey[key] || {};
  const isTold = (key) => paid.has(key) && NS.GanttReach.open(out, 'payments', of(key).project);
  const isShut = (key) => of(key).invoice === true && !(out.byKey[key] || {}).created && !isTold(key);`;

/** What the design system's rules make of the plan for this person, one who is nobody of it under an id of nobody's. */
function cut(script: string, plan: GanttPlan, one: Ticked): unknown {
  const [{ roles }, member] = heldBy(plan, { ...one, person: one.person ?? 'nobody' });
  const byKey = Object.fromEntries(plan.items.map((item) => [item.key, item]));
  return designed(`${CUT} ${script}`, { data: { ...plan, roles, members: [member], byKey }, member });
}

/** What this person is sent of the plan, everybody of it on the workspace's team. */
function seenBy(plan: GanttPlan, one: Ticked): GanttPlan {
  return planSeen(plan, { rights: rightsOf(plan, one), team: new Set(plan.people.map(({ id }) => id)) });
}

/** A record's name and how much of it is told. */
function told(name: string, isWhole: boolean, less: string): string {
  return `${name} ${isWhole ? 'whole' : less}`;
}

test.prop([plans, ticked])(
  'the projects and the tasks sent are the design system’s, but for an invoice of closed payments or with none sent on it',
  (plan, one) => {
    const { projects, items, marks } = seenBy(plan, one);
    const sent = {
      projects: projects.map(({ id, paid }) => told(id, paid === undefined, String(paid))),
      items: items.map(({ key, created }) => told(key, created !== null, 'named')),
      marks: Object.keys(marks ?? {}),
    };
    const inOrder = { ...sent, items: sent.items.toSorted(), marks: sent.marks.toSorted() };
    const script = `return { projects: out.projects.map((p) => by(p.id, p.paid === undefined, p.paid)),
      items: out.items.filter((i) => !isShut(i.key)).map((i) => by(i.key, !!i.created, 'named')).sort(),
      marks: Object.keys(out.marks || {}).filter((key) => !isShut(key)).sort() };`;
    assert.deepEqual(inOrder, cut(script, plan, one));
  },
);

test.prop([plans, ticked])(
  'the money sent is the design system’s, but for a fee of closed costs in part and the payments closed to its reader',
  (plan, one) => {
    const { payments = [], costs = [], unplaced = [] } = seenBy(plan, one);
    const sent = {
      payments: [...payments, ...unplaced].map(({ id }) => id),
      costs: costs.map(({ id, payments: of }) => [id, of]),
    };
    const script = `const ids = new Set(out.payments.map((p) => p.id)), whole = out.costs.filter((c) => c.log.length > 0);
      return { payments: [...ids, ...(out.unplaced || []).map((p) => p.id)], costs: whole.map((c) => [c.id, c.payments.filter((id) => ids.has(id))]) };`;
    assert.deepEqual(crossed(sent), cut(script, plan, one));
  },
);

test.prop([worked, ticked])(
  'of the people sent, the cards, the agreements, the leave and the days away are the design system’s, but for whom an invoice alone puts on a project',
  (plan, one) => {
    const { people, timeOff } = seenBy(plan, one);
    const ids = people.map(({ id }) => id);
    const sent = {
      people: people.map(({ id, card, leave }) => [id, card !== undefined, card?.terms !== undefined, !!leave]),
      timeOff: timeOff.map(({ person, state }) => told(person, state !== undefined, 'away')),
    };
    const script = `const ids = ${JSON.stringify(ids)}, has = (x) => x !== undefined;
      return { people: out.people.filter((p) => ids.includes(p.id)).map((p) => [p.id, has(p.card), has((p.card || {}).terms), has(p.leave)]),
        timeOff: out.timeOff.filter((t) => ids.includes(t.person)).map((t) => by(t.person, has(t.state), 'away')) };`;
    assert.deepEqual(sent, cut(script, plan, one));
  },
);

test.prop([worked, ticked])(
  'the hours sent are the design system’s, but for those on an invoice that neither a payment nor the costs tell of',
  (plan, one) => {
    const { worklogs } = seenBy(plan, one);
    const sent = Map.groupBy(worklogs, ({ key }) => key);
    const hours = [...sent].map(([key, logs]) => [key, logs.reduce((sum, log) => sum + log.hours, 0)]);
    const script = `const sums = {}; out.worklogs.filter((w) => !isShut(w.key) || NS.GanttReach.open(out, 'costs', of(w.key).project)).forEach((w) => { sums[w.key] = (sums[w.key] || 0) + w.hours; });
      return Object.entries(sums);`;
    const cutHours = cut(script, plan, one);
    assert.deepEqual(
      Object.fromEntries(hours),
      Object.fromEntries(z.array(z.tuple([z.string(), z.number()])).parse(cutHours)),
    );
  },
);

/** Where the plan names an invoice's task: one the design system sends by its name to whoever reads the tasks. */
const isOfWork = (key: string | null): boolean => !String(key).endsWith(':money');

/** Any plan with links between tasks that are no invoice's alone, and the histories that tell of such. */
const linked = plans.map((plan) => ({
  ...plan,
  links: plan.links.filter(({ from, to }) => isOfWork(from) && isOfWork(to)),
  items: plan.items.map((item) => ({
    ...item,
    history: item.history.filter((line) => line.field === 'link' && isOfWork(String(line.from ?? line.to))),
  })),
}));

test.prop([linked, ticked])(
  'AC2, AC6: the links sent and the lines of the histories about them are the design system’s, one of a closed task too',
  (plan, one) => {
    const { links, items } = seenBy(plan, one);
    const script = `const told = ({ link, comment, ...h }) => h;
      return { links: out.links, lines: out.items.filter((i) => !isShut(i.key)).map((i) => [i.key, i.history.map(told)]).sort() };`;
    const said = (line: TaskChange): unknown => without({ link: undefined, ...line }, ['link', 'comment']);
    const lines = items.map(({ key, history }) => [key, history.map(said)]);
    assert.deepEqual(crossed({ links, lines: lines.toSorted() }), cut(script, plan, one));
  },
);
