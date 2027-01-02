// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An AI client let in by Dana signed in: the app with sign-in over a copy in memory and the access use cases over a
 * store in memory, Dana allowing the Acme Agent on the consent page, the code exchanged.
 *
 * @remarks
 * As in `test/authorizing.ts`, the client is `client-1`, its grant `client-2` and its access token `secret-2`. The
 * workspace keeps the agent key `k3y` too, so a test can act as its owner beside the client.
 */
import { workspaceMember, type GanttPlan, type WorkspaceMember } from '@vikha/domain';
import { z } from 'zod';
import type { PeopleStores } from '../src/application/peoplePorts.ts';
import { withRecords } from '../src/application/planRecords.ts';
import type { PlanService } from '../src/application/refresh.ts';
import { keyDigest } from '../src/interface/agentKey.ts';
import type { Services } from '../src/interface/services.ts';
import { makeAccess } from './access.ts';
import { CALLED, KEY, type Fetch } from './agent.ts';
import {
  authorizeQuery,
  callWith,
  exchangeFields,
  posted,
  read,
  readCall,
  toCopy,
  tokenRequest,
} from './authorizing.ts';
import { MemoryMembers } from './memoryMembers.ts';
import { CALLBACK, makeEmail } from './factories.ts';
import type { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { makeEmptyPlan, makePeopleAway } from './planning.ts';
import { MemoryAgentKeys } from './agentKeys.ts';
import { folder, KeptReports, services } from './serving.ts';
import type { SignedIn } from '../src/application/signInPorts.ts';
import { makeSignedInApp } from './signedIn.ts';
import { makeSignedIn } from './signingIn.ts';
import { MemoryPayments } from './support.ts';

/** The app, the access parts behind it, the store of its workspace, and Dana's member record as the owner keeps it. */
export type DanasClient = ReturnType<typeof makeAccess> & {
  readonly fetch: Fetch;
  readonly workspaces: MemoryWorkspaces;
  readonly members: MemoryMembers;
  /** Keep Dana's member record as the owner, Nadia, sets it. */
  readonly setDana: (over: Partial<WorkspaceMember>) => Promise<void>;
};

/** Dana as the owner keeps her: a member on the team (`dev-1`) unless changed. */
function makeDana(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'member', ...over });
}

/** Keeps Dana's record among these members as the owner, Nadia, sets it. */
export const danaKeptIn =
  (members: MemoryMembers): DanasClient['setDana'] =>
  (over) =>
    members.keep('workspace-1', { member: makeDana(over), by: makeEmail('nadia'), note: '' });

/** A request to the copy as Dana signed in: her session's cookie on it. */
export function fromDana(request: Request): Request {
  const headers = new Headers(request.headers);
  headers.set('Cookie', 'vikha_access=access-1');
  return new Request(request, { headers });
}

/**
 * The app over a copy owned by this email (Nadia's unless given), Dana kept as `dana` says and signed in as
 * `signedIn` says, these services swapped in, answering these hosts too, her client let in with these rights.
 */
export async function danasClient(
  rights: 'read' | 'propose',
  over: {
    readonly owner?: string;
    readonly dana?: Partial<WorkspaceMember>;
    readonly signedIn?: Partial<SignedIn>;
    readonly swapped?: Partial<Services>;
    readonly hosts?: readonly string[];
  } = {},
): Promise<DanasClient> {
  const [made, members] = [makeAccess(), new MemoryMembers()];
  const setDana = danaKeptIn(members);
  if (over.dana !== undefined) await setDana(over.dana);
  const { app, identities, memory } = await makeSignedInApp(over.owner ?? makeEmail('nadia'), members, {
    swapped: {
      ...{ access: made.access, tokens: made.tokens, connections: made.connections },
      agentKeys: new MemoryAgentKeys(keyDigest(KEY)),
      ...over.swapped,
    },
    ...(over.hosts === undefined ? {} : { hosts: over.hosts }),
  });
  const signedIn = makeSignedIn(over.signedIn);
  identities.live.set('access-1', signedIn);
  memory.belonging.theirs.set(signedIn.email.toLowerCase(), ['workspace-1']);
  const fetch: Fetch = async (request) => app.fetch(request);
  await fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  await fetch(fromDana(posted('/mcp/consent', { request: authorizeQuery(), answer: 'allow', rights })));
  await fetch(tokenRequest(exchangeFields()));
  return { ...made, fetch, workspaces: memory.store, members, setDana };
}

/**
 * Dana's client over the plan `last` reads, which a save is made over too, Dana kept as `dana` says, these services
 * swapped in; a pull brings the same.
 */
export async function danasClientOver(
  last: PlanService['last'],
  dana: Partial<WorkspaceMember>,
  swapped: Partial<Services> = {},
): Promise<DanasClient> {
  const { plan: plans } = await services(folder(), new KeptReports());
  const ground = async () => (await last()).plan;
  const rebuiltAfter: PlanService['rebuiltAfter'] = async (save, heldStill) => {
    await heldStill(ground);
    return save(ground);
  };
  const plan = Object.assign(plans, { last, refresh: last, ground, rebuiltAfter });
  return danasClient('propose', { dana, swapped: { ...swapped, plan } });
}

/** Dana's client over this plan, Dana kept as `dana` says; a pull brings the same plan. */
export function danasPlanClient(plan: GanttPlan, dana: Partial<WorkspaceMember>): Promise<DanasClient> {
  return danasClientOver(() => Promise.resolve({ plan, notes: [] }), dana);
}

/** Dana's client over a plan with Dana and Pat and what these stores keep of them, Dana kept as `dana` says; the stores too. */
export async function danasPeopleClient<Stores extends Partial<PeopleStores>>(
  stores: Stores,
  dana: Partial<WorkspaceMember>,
): Promise<DanasClient & Stores> {
  const { people } = makePeopleAway(['dev-1', 'pm-1']);
  const sources = { payments: new MemoryPayments(), ...stores };
  const last = () => withRecords(makeEmptyPlan({ people }), sources, (id) => id);
  return { ...(await danasClientOver(last, dana, stores)), ...stores };
}

/** The text a tool answers Dana's client. */
export async function toldBy(
  client: DanasClient,
  name: string,
  args: Readonly<Record<string, unknown>> = {},
): Promise<string> {
  const [, called] = await readCall(await client.fetch(callWith('secret-2', name, args)));
  return z.object({ result: CALLED }).parse(called).result.content[0]?.text ?? '';
}

/** The plan's four answers to Dana: opened and refreshed on the page, read and refreshed by her client. */
export async function planAnswers(client: DanasClient): Promise<unknown[]> {
  const [, opened] = await read(await client.fetch(fromDana(toCopy('/api/plan'))));
  const [, refreshed] = await read(await client.fetch(fromDana(posted('/api/refresh', {}))));
  const told: unknown[] = [
    JSON.parse(await toldBy(client, 'read_plan')),
    JSON.parse(await toldBy(client, 'refresh_plan')),
  ];
  return [opened, refreshed, ...told];
}
