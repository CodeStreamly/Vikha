// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes of Settings → Connections: the AI clients let into the workspace, their rights, and disconnecting one.
 *
 * @remarks
 * Everybody in the workspace asks them for the clients they let in themselves, and who may edit its settings for all of
 * them (`clientsHere.ts`): to anybody else another person's client is as one that is not connected.
 *
 * `GET /api/connections` answers `{"clients": [...]}`, each with its grant as `id`, its name, when it was connected
 * and last used (ISO times, `lastUsedAt` null until it calls), its rights, and who allowed it (`allowedBy`, their
 * name and email, left out for one who may not see the workspace's people; null for a grant from before grants carried
 * a person, which works with the owner's access until someone allows the client again). At a workspace's own address the
 * list comes with `home`, the copy's own, where a client of any workspace connects (`places.ts`). `PUT /api/connections/<id>` with
 * `{"rights": "read" | "propose"}` and `DELETE /api/connections/<id>` answer the list after the change; 404 when no
 * client is connected by that id, 400 for a body that is not a change of rights. Both change this workspace alone: a
 * client that works in others too goes on there. One whose role is `client` lets no AI client in: they are answered 403
 * when they ask more rights for one from before.
 *
 * A client the person signed in let in comes with `places`, every workspace their browser knows with the client's rights
 * in it, and with `elsewhere: true` when it works in others besides (`connectionPlaces.ts`, where both are changed).
 */
import type { Hono } from 'hono';
import { NotFoundError } from '../application/money.ts';
import { isMore } from '../application/knownWorkspaces.ts';
import type { Connection } from '../domain/access.ts';
import { json, withBody, type Bound, type Ctx } from './answering.ts';
import { invalid, isMalformed, MAX_BODY, rightsChange } from './bodies.ts';
import { clientHere, clientsHere, NOT_BY_ROLE } from './clientsHere.ts';
import { endedEverywhere, movedAs, placesOfTheirs } from './connectionPlaces.ts';
import { homeField } from './places.ts';
import type { ServedWorkspaces, Services } from './services.ts';
import { servicesIn } from './requestWorkspace.ts';
import { accessIn, roleOfAsker } from './rights.ts';

/** A grant's id in a path: a UUID in the copy, any short id in tests. */
const GRANT = '/api/connections/:grant{[A-Za-z0-9-]{1,64}}';

/** Why a change of a client that was disconnected meanwhile, or never let in, is refused, as the page shows it. */
const NOT_CONNECTED = 'This client is not connected any more';

/** A moment in seconds as an ISO time. */
function isoOf(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/**
 * A connected client as the page gets it.
 *
 * @security one who may see the workspace's people - who allowed the client, by name and email
 */
function shown(client: Connection, isPersonSeen: boolean): Record<string, unknown> {
  const lastUsedAt = client.lastUsedAt === null ? null : isoOf(client.lastUsedAt);
  return {
    id: client.grant,
    name: client.name,
    connectedAt: isoOf(client.connectedAt),
    lastUsedAt,
    rights: client.rights,
    ...(isPersonSeen ? { allowedBy: client.person } : {}),
  };
}

/**
 * The client of the grant given the rights the body sets; null once it has them, else why the asker's role gives no more.
 *
 * @remarks
 * Rights it has already are not written again: what somebody else gave it meanwhile stays.
 */
async function rightsSet(c: Ctx, grant: string, text: string): Promise<Response | null> {
  const services: Services = servicesIn(c);
  const rights = rightsChange(text);
  const before = (await clientHere(c, grant)).rights;
  if (rights === before) return null;
  const isMoreOff = roleOfAsker(c, services) === 'client' && isMore(rights, before);
  if (isMoreOff) return json(c, 403, { error: NOT_BY_ROLE });
  await services.connections.change(grant, rights);
  return null;
}

/** The client of the grant disconnected; nothing to answer itself. */
async function disconnected(c: Ctx, grant: string): Promise<null> {
  const services: Services = servicesIn(c);
  await clientHere(c, grant);
  await services.connections.revoke(grant);
  return null;
}

/** What is asked of the clients of the workspace served, whichever others the copy has. */
interface Asked {
  readonly c: Ctx;
  readonly served: ServedWorkspaces;
}

/**
 * The connected clients after the change with 200, or what the page shows for a change that could not be made: what the
 * change answers itself, if anything.
 */
async function changed({ c, served }: Asked, change: () => Promise<Response | null>): Promise<Response> {
  try {
    const refused = await change();
    if (refused !== null) return refused;
    const isPersonSeen = accessIn(c, servicesIn(c)).areas.people !== 'none';
    const clients = await clientsHere(c);
    const places = await placesOfTheirs(c, served, clients);
    const rows = clients.map((client) => ({ ...shown(client, isPersonSeen), ...places.get(client.grant) }));
    return json(c, 200, { clients: rows, ...homeField(c) });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid('change of rights', error) });
    if (error instanceof NotFoundError) return json(c, 404, { error: NOT_CONNECTED });
    throw error;
  }
}

/** The routes of Settings → Connections, in the workspace each request is served from. */
export function connectionRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  const asked = (c: Ctx): Asked => ({ c, served });
  app.get('/api/connections', (c) => changed(asked(c), () => Promise.resolve(null)));
  app.put(GRANT, (c) =>
    withBody(c, MAX_BODY, (text) => changed(asked(c), () => rightsSet(c, c.req.param('grant'), text))),
  );
  app.delete(GRANT, (c) => changed(asked(c), () => disconnected(c, c.req.param('grant'))));
  app.put(`${GRANT}/places`, (c) =>
    withBody(c, MAX_BODY, (text) => changed(asked(c), () => movedAs(c, served, { grant: c.req.param('grant'), text }))),
  );
  app.delete(`${GRANT}/everywhere`, (c) => changed(asked(c), () => endedEverywhere(c, served, c.req.param('grant'))));
}
