// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent working over a workspace's statuses and types: Dana's client let in, the lists and the plan's tasks in
 * memory, and what its tools answer.
 */
import type { GanttItem, WorkLists, WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import { withRecords } from '../src/application/planRecords.ts';
import { CALLED } from './agent.ts';
import { callWith, isErrorOf, readCall } from './authorizing.ts';
import { danasClientOver, type DanasClient } from './grantPeople.ts';
import { makeEmptyPlan, makeMilestone } from './planning.ts';
import { MemoryPayments } from './support.ts';
import { MemoryWork } from './memoryWork.ts';
import { makeLumenWork } from './work.ts';

/** One who may change the settings and sees every project. */
const SETTING = { role: 'manager', access: { projects: 'all', areas: { settings: 'edit' } } } as const;

/** Why an agent makes a change, and for whom. */
export const WHY = { by: 'dev-1', comment: 'agreed with the team' };

/** Three tasks of the site, two to start and one done, and one done of a project Dana may not see. */
export function makeLumenTasks(): GanttItem[] {
  return [
    makeMilestone({ key: 'LW-1', type: 'task', status: 'To Do' }),
    makeMilestone({ key: 'LW-2', type: 'story', status: 'To Do' }),
    makeMilestone({ key: 'LW-3', status: 'Done' }),
    makeMilestone({ key: 'LW-4', type: 'subtask', status: 'Done', project: 'studio' }),
  ];
}

/** Calls a tool: whether it refused, and what it answered: its value, or the words of the refusal. */
export type Calling = (name: string, args?: Readonly<Record<string, unknown>>) => Promise<readonly [boolean, unknown]>;

/** Dana's client and the statuses and types its tools change. */
interface WorkingAgent {
  readonly work: MemoryWork;
  readonly client: DanasClient;
  readonly call: Calling;
}

/** Calls the tools as this client does, or as one holding this token does. */
export function callerOf(client: DanasClient, token = 'secret-2'): Calling {
  return async (name, args = {}) => {
    const [, answered] = await readCall(await client.fetch(callWith(token, name, args)));
    const text = z.object({ result: CALLED }).parse(answered).result.content[0]?.text ?? '';
    return isErrorOf(answered) === true ? [true, text] : [false, JSON.parse(text)];
  };
}

/** Dana's client, Dana kept as given, over a workspace with these lists and these tasks (Lumen Works' unless given). */
export async function makeWorkingAgent({
  dana = SETTING,
  lists = makeLumenWork(),
  items = makeLumenTasks(),
}: {
  readonly dana?: Partial<WorkspaceMember>;
  readonly lists?: WorkLists;
  readonly items?: GanttItem[];
} = {}): Promise<WorkingAgent> {
  const work = new MemoryWork(lists);
  const last = () =>
    withRecords(makeEmptyPlan({ items }), { payments: new MemoryPayments(), work }, (project) => project);
  const client = await danasClientOver(last, dana, { work });
  return { work, client, call: callerOf(client) };
}
