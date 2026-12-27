// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The connected AI clients of the workspace a request is served from, as the person who asks is shown them
 * (`domain/clientsSeen.ts`): the routes list, change and end no other.
 */
import { NotFoundError } from '../application/money.ts';
import type { Connection } from '../domain/access.ts';
import { clientsSeen } from '../domain/clientsSeen.ts';
import type { Ctx } from './answering.ts';
import { servicesIn } from './requestWorkspace.ts';
import { accessIn } from './rights.ts';

/** Why one whose role in the workspace is client lets no AI client in, and gives none more rights. */
export const NOT_BY_ROLE = 'Your role in this workspace is client, and a client lets no app into it: ask its owner';

/** The clients the person who asks is shown. */
export async function clientsHere(c: Ctx): Promise<readonly Connection[]> {
  const services = servicesIn(c);
  const asking = { access: accessIn(c, services), email: c.get('signedIn')?.email ?? null };
  return clientsSeen(await services.connections.list(), asking);
}

/**
 * The client of this grant.
 *
 * @throws NotFoundError when the person is shown none by it: it is not connected, or is somebody else's.
 */
export async function clientHere(c: Ctx, grant: string): Promise<Connection> {
  const client = (await clientsHere(c)).find((one) => one.grant === grant);
  if (client === undefined) throw new NotFoundError(grant);
  return client;
}
