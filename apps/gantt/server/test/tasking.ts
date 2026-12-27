// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dana's client over a workspace that keeps «Harbor» and «Pier» in Vikha: what the routes of its tasks answer her, and
 * the plan she opens next; her agent let in with the rights asked for.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import { posted, read, toCopy } from './authorizing.ts';
import { danasClient, fromDana, type DanasClient } from './grantPeople.ts';
import { makeAdding, makeAsked, makeMaker } from './ownProjects.ts';
import { folder, KeptReports, services } from './serving.ts';

/** A manager who sees every project. */
const ALL: Partial<WorkspaceMember> = { role: 'manager' };

/** One who sees «Harbor» alone. */
export const HARBOR: Partial<WorkspaceMember> = { role: 'manager', access: { projects: ['harbor'] } };

/** Dana's client over a workspace that keeps «Harbor» and «Pier», with the services it is served by. */
export async function tasking(
  dana: Partial<WorkspaceMember> = ALL,
  rights: 'read' | 'propose' = 'propose',
): Promise<DanasClient> {
  const { plan, projects, tasks, work } = await services(folder(), new KeptReports());
  for (const name of ['Harbor', 'Pier']) await projects.add(makeMaker(), makeAsked({ name }), makeAdding());
  return danasClient(rights, { dana, swapped: { plan, projects, tasks, work } });
}

/** What Dana is answered to this body at this path under the tasks. */
export async function sent({ fetch }: DanasClient, path: string, body: object): Promise<[number, unknown]> {
  const answer = await fetch(fromDana(posted(`/api/tasks${path}`, body)));
  return read(answer);
}

/** A task of an answer or of a plan, by what these tests ask of it. */
export const TASK = z.looseObject({ key: z.string() });

/** The task Dana is answered with, 200 said. */
export async function saved(dana: DanasClient, path: string, body: object): Promise<z.infer<typeof TASK>> {
  const [status, answer] = await sent(dana, path, body);
  assert.deepEqual([status, answer], [200, answer]);
  return z.object({ task: TASK }).parse(answer).task;
}

/** The task of this key in the plan Dana opens; undefined when it is not there. */
export async function opened(dana: DanasClient, key: string): Promise<z.infer<typeof TASK> | undefined> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const { plan } = z.object({ plan: z.object({ items: z.array(TASK) }) }).parse(answer);
  return plan.items.find((item) => item.key === key);
}
