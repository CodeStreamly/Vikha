// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent that asks for a copy of the data and opens the link it is given: the links, the files of all the data and the
 * day of the last one in memory, for the tests of both.
 *
 * @remarks
 * It is 15 January 2027, 08:00 UTC, until a test moves the moment; the n-th link's secret is `secret-n`.
 */
import type { WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import type { PlanService } from '../src/application/refresh.ts';
import type { Services } from '../src/interface/services.ts';
import { StoppedMoment } from './access.ts';
import type { Fetch } from './agent.ts';
import { backupOver, MemoryBackupLog, MemoryDataFiles } from './backingUp.ts';
import { makeTwoProjectPlan } from './exporting.ts';
import { makeEmail } from './factories.ts';
import { fileLinksOver, MemoryFileLinks } from './fileLinks.ts';
import { danasClient, danasClientOver, type DanasClient } from './grantPeople.ts';
import { standingPlan } from './heldPlan.ts';
import { KeptReports } from './serving.ts';
import { callerOf, type Calling } from './workingAgent.ts';

/** What the copies are made of and kept in, and the services over them. */
export interface CopiesKept {
  readonly links: MemoryFileLinks;
  readonly files: MemoryDataFiles;
  readonly log: MemoryBackupLog;
  readonly moment: StoppedMoment;
  readonly reports: KeptReports;
  readonly swapped: Pick<Services, 'fileLinks' | 'backup' | 'reporter'>;
}

/** Links, files and a last day, none yet. */
export function keptCopies(): CopiesKept {
  const [links, files] = [new MemoryFileLinks(), new MemoryDataFiles()];
  const [log, moment, reports] = [new MemoryBackupLog(), new StoppedMoment(), new KeptReports()];
  const swapped = { fileLinks: fileLinksOver(links, moment), backup: backupOver(files, log), reporter: reports };
  return { links, files, log, moment, reports, swapped };
}

/** Open the link as whoever holds it does: with nothing but it. */
export function openedBy(fetch: Fetch, link: string, init: RequestInit = {}): Promise<Response> {
  return fetch(new Request(link, { ...init, headers: { Host: new URL(link).host } }));
}

/** The link of an answer that was given. */
export function linkIn([isRefused, answer]: readonly [boolean, unknown]): string {
  if (isRefused) throw new Error(`refused: ${String(answer)}`);
  return z.object({ link: z.string() }).parse(answer).link;
}

/** Dana's agent, what it asks for, and what came of it. */
interface SavingAgent extends CopiesKept {
  readonly client: DanasClient;
  readonly call: Calling;
  /** Ask for a copy. */
  readonly save: (args: Readonly<Record<string, unknown>>) => ReturnType<Calling>;
  /** Ask for a copy and open its link. */
  readonly saved: (args: Readonly<Record<string, unknown>>) => Promise<Response>;
}

/** This client as an agent that saves copies to these. */
function savingAs(client: DanasClient, kept: CopiesKept): SavingAgent {
  const call = callerOf(client);
  const save: SavingAgent['save'] = (args) => call('save_copy', args);
  const saved: SavingAgent['saved'] = async (args) => openedBy(client.fetch, linkIn(await save(args)));
  return { ...kept, client, call, save, saved };
}

/**
 * Dana's agent over a workspace of two projects, «Harbor site» and «app», Dana a manager there unless kept as given;
 * `pulled` is the pull each reading of the plan for somebody waits for.
 */
export async function savingAgent(
  dana: Partial<WorkspaceMember> = { role: 'manager' },
  pulled: () => Promise<unknown> = () => Promise.resolve(),
): Promise<SavingAgent> {
  const kept = keptCopies();
  const made = makeTwoProjectPlan();
  const projects = made.projects.map((one) => (one.id === 'site' ? { ...one, name: 'Harbor site' } : one));
  const plan = { ...made, projects };
  const last: PlanService['last'] = async (waited) => {
    if (waited !== undefined) await pulled().then(waited);
    return { plan, notes: [] };
  };
  return savingAs(await danasClientOver(last, dana, kept.swapped), kept);
}

/**
 * The agent of Dana, who owns the copy's first workspace unless another does, with these rights, on a copy answering
 * these hosts too, its owner named by this address where one is.
 */
export async function ownersAgent(
  over: {
    readonly rights?: 'read' | 'propose';
    readonly owner?: string;
    readonly hosts?: readonly string[];
    readonly namedOwner?: string;
  } = {},
): Promise<SavingAgent> {
  const { rights = 'propose', owner = makeEmail(), hosts = [], namedOwner = null } = over;
  const kept = keptCopies();
  return savingAs(await danasClient(rights, { owner, hosts, swapped: { ...kept.swapped, namedOwner } }), kept);
}

/** Dana's agent over the workspace's own plan, whose line a test holds (`askedWhileHeld`), Dana kept as given. */
export async function waitingAgent(
  over: Pick<NonNullable<Parameters<typeof danasClient>[1]>, 'owner' | 'dana' | 'hosts'> & {
    readonly namedOwner?: string;
  } = {},
): Promise<SavingAgent & { readonly plan: PlanService }> {
  const { namedOwner = null, ...lets } = over;
  const [kept, plan] = [keptCopies(), await standingPlan()];
  const client = await danasClient('propose', { ...lets, swapped: { ...kept.swapped, namedOwner, plan } });
  return { ...savingAs(client, kept), plan };
}
