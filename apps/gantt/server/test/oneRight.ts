// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dana, whose role has exactly the acts named or every act but them, in a workspace that keeps something of every kind,
 * and what the page and her agent answer to the same work asked of them.
 */
import { ROLE_KINDS, type Role, type RoleAct, type RoleKind, type RoleRow, type WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import { KEY } from './agent.ts';
import { MemoryAgentKeys } from './agentKeys.ts';
import { posted, read } from './authorizing.ts';
import { keyDigest } from '../src/interface/agentKey.ts';
import type { TimeOffStep } from '../src/domain/keepingTimeOff.ts';
import { OWNERS_RIGHTS } from '../src/domain/rights.ts';
import type { Services } from '../src/interface/services.ts';
import { danasClient, fromDana, type DanasClient } from './grantPeople.ts';
import { makeAdding, makeAsked, makeMaker } from './ownProjects.ts';
import { makeTaskAdding } from './ownTasks.ts';
import { makePlanCost } from './planning.ts';
import { folder, KeptReports, services } from './serving.ts';
import { FIRST_ID, makeKeptTimeOff, makeTimeOffChange } from './timeOff.ts';
import { makeSigned } from './taskingAgent.ts';
import { callerOf } from './workingAgent.ts';
import { BY_ITSELF } from '../src/application/author.ts';

/** An act of a kind, as `tasks.change`. */
export type Tick = `${RoleKind}.${RoleAct}`;

/** Every act of every kind. */
export const EVERYTHING: readonly Tick[] = ROLE_KINDS.flatMap(({ id, acts }) =>
  acts.map((act): Tick => `${id}.${act}`),
);

/** A role with this act alone, on every record, not even seeing what is acted on. */
export function only(tick: Tick): Role {
  const rows = ROLE_KINDS.flatMap(({ id, acts }) =>
    acts.filter((act) => tick === `${id}.${act}`).map((act) => [id, { do: [act], whose: 'all' }] as const),
  );
  return { id: 'member', name: null, can: Object.fromEntries(rows) };
}

/** The id of the time off of pm-1 that waits for a decision; {@link FIRST_ID} is approved. */
export const WAITING_ID = FIRST_ID.replace('1', '2');

/** The one receipt of the first payment. */
export const KEPT_RECEIPT = { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' };

/** The role «member» as this workspace has it: these acts, each on every record, and seeing what is acted on. */
export function roleWith(ticks: readonly Tick[]): Role {
  const rows = ROLE_KINDS.flatMap(({ id, acts }) => {
    const held = acts.filter((act) => ticks.includes(`${id}.${act}`));
    const row: RoleRow = { do: acts.filter((act) => act === 'see' || held.includes(act)), whose: 'all' };
    return held.length === 0 ? [] : [[id, row] as const];
  });
  return { id: 'member', name: null, can: Object.fromEntries(rows) };
}

/** The line that begins time off. */
const makeStep = (action: 'timeOff.add' | 'timeOff.ask'): TimeOffStep => ({
  ...makeTimeOffChange(action),
  at: '2026-12-03T14:05',
});

/** Dana's client, the services that serve it, and the workspace's key. */
export type DanaServed = DanasClient & { readonly kept: Services; readonly keys: MemoryAgentKeys };

/** Dana with this role, on every project or these, where projects, tasks, money, people and time off are kept. */
async function danaAs(role: Role, access: WorkspaceMember['access'] = {}): Promise<DanaServed> {
  const kept = await services(folder(), new KeptReports());
  const viewer = { rights: OWNERS_RIGHTS, team: new Set<string>() };
  const maker = { by: 'dev-1', viewer, heldStill: BY_ITSELF.heldStill, again: () => Promise.resolve(viewer) };
  await kept.projects.add(makeMaker(), makeAsked(), makeAdding());
  await kept.tasks.add(maker, makeTaskAdding({ kind: 'epic', title: 'Launch' }));
  await kept.tasks.add(maker, makeTaskAdding());
  const change = { action: 'cost.add', by: 'dev-1', comment: 'a seat', summary: 'Added 300 USD' } as const;
  await kept.costs.save(makePlanCost({ id: null, project: 'acmewebsite' }), change, BY_ITSELF);
  await kept.timeOff.add({
    off: makeKeptTimeOff({ person: 'pm-1', state: 'approved' }),
    step: makeStep('timeOff.add'),
  });
  await kept.timeOff.add({ off: makeKeptTimeOff({ person: 'pm-1' }), step: makeStep('timeOff.ask') });
  const { plan, planEvents, projects, tasks, work, money, costs, decisions } = kept;
  const { settings, timeOff, cards, notes, profiles } = kept;
  const plans = { plan, planEvents, projects, tasks, work, money, costs, decisions };
  const swapped = { ...plans, settings, timeOff, cards, notes, profiles };
  const agentKeys = new MemoryAgentKeys(keyDigest(KEY));
  const dana = await danasClient('propose', { dana: { access }, swapped: { ...swapped, agentKeys } });
  dana.members.held.push(role);
  return { ...dana, kept, keys: agentKeys };
}

/** Dana, whose role has these acts alone. */
export const danaWith = (ticks: readonly Tick[]): Promise<DanaServed> => danaAs(roleWith(ticks));

/** One piece of work as the page sends it, its path, its body and its method (`POST` unless said), and as a tool does. */
export interface Work {
  readonly page: readonly [path: string, body: object, method?: 'POST' | 'PUT'];
  readonly tool: readonly [name: string, args: Readonly<Record<string, unknown>>];
}

/** What a door answered: `done`, or how it refused. */
export type Answered = string | readonly [status: number, why: string];

/** What the page is answered to this work asked by Dana. */
export async function pageAnswer(dana: DanasClient, [path, body, method = 'POST']: Work['page']): Promise<Answered> {
  const sent = fromDana(posted(path, body));
  const [status, answer] = await read(await dana.fetch(new Request(sent, { method })));
  return status < 300 ? 'done' : [status, z.object({ error: z.string() }).parse(answer).error];
}

/** What the page is answered to this work asked by one whose role has these acts alone. */
export async function answeredOnPage(ticks: readonly Tick[], page: Work['page']): Promise<Answered> {
  return pageAnswer(await danaWith(ticks), page);
}

/** What her agent is answered to it, or one that holds this token or key. */
export async function toolAnswer(
  dana: DanasClient,
  { tool: [name, args] }: Pick<Work, 'tool'>,
  token?: string,
): Promise<Answered> {
  const [isRefused, said] = await callerOf(dana, token)(name, { ...args, ...makeSigned(name) });
  return isRefused ? String(said) : 'done';
}

/** What one is answered whose role has these acts: on the page and by an agent, each in a workspace of its own. */
export async function answeredWith(ticks: readonly Tick[], work: Work): Promise<readonly Answered[]> {
  return [await answeredOnPage(ticks, work.page), await toolAnswer(await danaWith(ticks), work)];
}

/**
 * What the page and the agent are answered to the work: of one whose role has the first of these acts alone, the
 * second alone, and so on, and then of one whose role has every act but these.
 */
export async function answeredByRight(ticks: readonly Tick[], work: Work): Promise<readonly (readonly Answered[])[]> {
  const others = EVERYTHING.filter((tick) => !ticks.includes(tick));
  const answers: (readonly Answered[])[] = [];
  for (const held of [...ticks.map((tick) => [tick]), others]) answers.push(await answeredWith(held, work));
  return answers;
}

/** The role with every act, each on the projects it is given on. */
function roleOfProjects(): Role {
  const rows = ROLE_KINDS.map(({ id, acts }): [RoleKind, RoleRow] => [id, { do: acts, whose: 'projects' }]);
  return { id: 'member', name: null, can: Object.fromEntries(rows) };
}

/** Dana, who may do everything on this project alone and with the records of its people, or this. */
export function danaWithin(project: string, can?: Role['can']): Promise<DanaServed> {
  return danaAs(can === undefined ? roleOfProjects() : { ...roleOfProjects(), can }, { projects: [project] });
}

/** What the page and the agent are answered to the work, asked by one who may do everything on this project alone, or this. */
export async function answeredWithin(project: string, work: Work, can?: Role['can']): Promise<readonly Answered[]> {
  return [
    await pageAnswer(await danaWithin(project, can), work.page),
    await toolAnswer(await danaWithin(project, can), work),
  ];
}
