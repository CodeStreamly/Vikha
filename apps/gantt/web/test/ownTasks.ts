// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A project of Acme whose tasks are kept in Vikha, for the page's tests: a task of it, and the plan it stands on. */
import type { TaskAdding, WorkLists } from '@vikha/domain';
import type { Opened } from '../src/application/loadPlan.ts';
import type { WindowTask } from '../src/application/ownTaskChange.ts';
import type { PulledPlan } from '../src/application/ports.ts';
import { prepare } from '../src/domain/plan.ts';
import { plan } from './fixtures.ts';

/** The project made in Vikha itself. */
export const PROJECT = { id: 'shop', name: 'Shop', own: true, priority: 5, team: ['dev-1'] };

/** The day every task here was made. */
const MADE = '2026-12-01';

/** «Checkout» of the shop, a task of the starting type, not started; as the server sends it. */
export function makeOwnTask(over: Partial<WindowTask> = {}): WindowTask {
  return {
    ...{ key: 'AC-1', type: 'task', title: 'Checkout', project: PROJECT.id, parent: null, epic: null },
    ...{ kind: 'task', kindName: null, state: 'todo', statusName: null, status: 'To Do', cat: 'todo', column: null },
    ...{ start: null, due: null, notBefore: null, notAfter: null, assignee: null, owner: null, blockedNote: null },
    ...{ estimate: null, estimateAt: null, remaining: null, spent: null, ai: null, description: null },
    ...{ criteria: null, repo: null, components: null, agents: null, agentsBy: null },
    ...{ created: MADE, closed: null, history: [], comments: [], labels: null },
    priority: over.type === 'epic' || over.type === 'subtask' ? null : 'normal',
    ...over,
  };
}

/** «Checkout» asked for in the shop's form with nothing else said, any of it said otherwise, as the server is sent it. */
export const makeTaskAsked = (over: Partial<TaskAdding['task']> = {}): TaskAdding['task'] => ({
  ...{ title: 'Checkout', project: PROJECT.id, kind: 'task', state: 'todo', priority: 'normal' },
  ...over,
});

/** The shop's plan with these tasks and the workspace's lists, as the page has it open; `projects` in place of the shop alone. */
export function makeOpenedShop(
  items: readonly WindowTask[],
  work: WorkLists,
  projects: PulledPlan['projects'] = [PROJECT],
): Extract<Opened, { readonly plan: PulledPlan }> {
  const people = [{ id: 'dev-1', name: 'Dana Reyes', short: 'Dana', norm: 40 }];
  const shop = { ...plan([]), jiraBase: '', projects, people, items: [...items], work };
  return { plan: shop, strip: '', state: 'ready' };
}

/** The shop's plan as GanttApp and the design system's own functions take it. */
export function makeShop(items: readonly WindowTask[], work: WorkLists): ReturnType<typeof prepare> {
  return prepare(makeOpenedShop(items, work).plan);
}
