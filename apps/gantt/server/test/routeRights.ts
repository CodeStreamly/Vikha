// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rights guard with nothing behind it: every request it lets through is answered `through`, so a refusal is its own
 * and never that of the work asked for.
 */
import { ROLE_KINDS, workspaceMember, type RoleRows, type RoleWhose } from '@vikha/domain';
import { Hono } from 'hono';
import { z } from 'zod';
import { TeamAccess } from '../src/application/teamAccess.ts';
import type { SignedIn } from '../src/application/signInPorts.ts';
import type { Bound } from '../src/interface/answering.ts';
import { rightsRoutes } from '../src/interface/rights.ts';
import type { Services } from '../src/interface/services.ts';
import { openKeptCopy } from './copying.ts';
import { makeEmail } from './factories.ts';
import { MemoryMembers } from './memoryMembers.ts';
import type { Tick } from './oneRight.ts';
import { folder, KeptReports, services } from './serving.ts';
import { makeSignedIn } from './signingIn.ts';

/** Where the copy that is asked runs. */
type Place = 'its own machine' | 'a server';

/** What the guard answers one whose role has these rows, asking as `POST /api/costs`: `through`, or why it refuses. */
type Guard = (request: string, can: RoleRows, on?: Place) => Promise<string>;

/** The members of a workspace where Dana alone has a role, which has these rows. */
async function membersWith(role: 'member' | 'client', can: RoleRows): Promise<MemoryMembers> {
  const members = new MemoryMembers();
  const member = workspaceMember({ email: makeEmail('dana'), person: 'dev-1', role });
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  members.held.push({ id: role, name: null, can });
  return members;
}

/** What the guard of the copy with these services, running here, answers this person's request; null: it names nobody. */
async function answered(held: Services, request: string, asked: { on: Place; who: SignedIn | null }): Promise<string> {
  const app = new Hono<Bound>();
  app.use(async (c, next) => {
    c.set('services', held);
    if (asked.who !== null) c.set('signedIn', asked.who);
    c.set('isLocalCopy', asked.on === 'its own machine');
    await next();
  });
  rightsRoutes(app, held);
  app.all('*', (c) => c.json({ error: 'through' }));
  const [method = '', path = ''] = request.split(' ');
  const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { method }));
  return z.object({ error: z.string() }).parse(await answer.json()).error;
}

/** The services of a copy Nadia owns. */
async function nadias(): Promise<Services> {
  const { copy } = await openKeptCopy();
  return { ...(await services(folder(), new KeptReports())), workspace: copy };
}

/** The guard of a copy Nadia owns, asked by Dana, who has this role in its workspace. */
export async function openGuard(role: 'member' | 'client' = 'member'): Promise<Guard> {
  const others = await nadias();
  return async (request, can, on = 'its own machine') => {
    const held = { ...others, team: new TeamAccess(others.workspace, await membersWith(role, can)) };
    return answered(held, request, { on, who: makeSignedIn({ email: makeEmail('dana') }) });
  };
}

/** What the guard of a copy Nadia owns, running here, answers a request that names nobody. */
export async function askedByNobody(request: string, on: Place): Promise<string> {
  return answered(await nadias(), request, { on, who: null });
}

/** The acts each of which alone, over these records, takes the request through the guard. */
export async function letThroughBy(guard: Guard, request: string, whose: RoleWhose): Promise<Tick[]> {
  const through: Tick[] = [];
  for (const { id, acts } of ROLE_KINDS) {
    for (const act of acts) {
      const answer = await guard(request, { [id]: { do: [act], whose } });
      if (answer === 'through') through.push(`${id}.${act}`);
    }
  }
  return through;
}
