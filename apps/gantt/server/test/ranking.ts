// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priorities changed over HTTP by Dana, over a workspace that keeps «Harbor» and «Pier» in Vikha: what the routes
 * answer her, and what the plan she opens next says of the priorities.
 */
import type { PriorityAsked, PriorityGiving, WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import { posted, read, toCopy } from './authorizing.ts';
import { without } from '../src/domain/recording.ts';
import { fromDana, type DanasClient } from './grantPeople.ts';
import { makeTaskAdding } from './ownTasks.ts';
import { saved, tasking } from './tasking.ts';
import { callerOf, type Calling } from './workingAgent.ts';

/** One who may change the workspace's settings and sees every project. */
export const SETTING = { role: 'manager', access: { areas: { settings: 'edit' } } } as const;

/** Dana's client over «Harbor» and «Pier», with what her agent calls. */
export async function rankingAgent(
  dana: Partial<WorkspaceMember> = SETTING,
): Promise<{ readonly dana: DanasClient; readonly call: Calling }> {
  const client = await tasking(dana);
  return { dana: client, call: callerOf(client) };
}

/** What Dana is answered to this change of the workspace's priorities, or to a body of another shape. */
export async function ranks(dana: DanasClient, change: PriorityAsked | object): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(posted('/api/workspace/work', { change, comment: 'agreed' }))));
}

/** The body that gives a project its choice, as the page sends it. */
export function makeGiveBody({ action, seen, priorities, moves }: PriorityGiving): object {
  const change = { action, by: 'dev-1', comment: 'agreed', summary: '' };
  return { project: { priorities }, seen, moves, change };
}

/** What Dana is answered to this choice of a project, or to a body of another shape. */
export async function gives(
  dana: DanasClient,
  project: string,
  asked: PriorityGiving | object,
): Promise<[number, unknown]> {
  const body = 'moves' in asked && 'action' in asked ? makeGiveBody(asked) : asked;
  return read(await dana.fetch(fromDana(posted(`/api/projects/${project}`, body))));
}

/** What a plan says of the priorities. */
const RANKED = z.object({
  plan: z.object({
    work: z.object({ priorities: z.unknown(), priority: z.unknown() }),
    projects: z.array(z.object({ id: z.string(), priorities: z.unknown().optional() })),
    items: z.array(z.object({ key: z.string(), priority: z.unknown().optional(), history: z.unknown().optional() })),
  }),
});

/** What the plan Dana opens says of the priorities: the workspace's, what this project chose, and what its tasks have. */
export async function ranked(dana: DanasClient, project = 'harbor'): Promise<Readonly<Record<string, unknown>>> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const { work, projects, items } = RANKED.parse(answer).plan;
  const own = items.filter(({ key }) => key.startsWith(project.slice(0, 4).toUpperCase()));
  return {
    ...work,
    choice: projects.find(({ id }) => id === project)?.priorities,
    tasks: Object.fromEntries(own.map(({ key, priority }) => [key, priority])),
    history: Object.fromEntries(own.map(({ key, history }) => [key, history])),
  };
}

/** The status of an answer and what a refusal says beside its words. */
export function wordless([status, answer]: readonly [number, unknown]): readonly [number, object] {
  return [status, without(z.looseObject({ error: z.string().min(1) }).parse(answer), ['error'])];
}

/** Make a task of «Harbor» of each of these priorities, numbered from one; null: none is said. */
export async function rankedTasks(dana: DanasClient, ...priorities: readonly (string | null)[]): Promise<void> {
  for (const priority of priorities) await saved(dana, '', makeTaskAdding({ priority }));
}

/** The status each of these is answered with when it is sent so. */
export async function statusesOf(
  bodies: readonly object[],
  send: (body: object) => Promise<[number, unknown]>,
): Promise<number[]> {
  const answers = await Promise.all(bodies.map(send));
  return answers.map(([status]) => status);
}
