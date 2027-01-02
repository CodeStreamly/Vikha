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
 * client that works in others too goes on there. More rights are given by the person who let the client in alone: another
 * is answered 403, whatever they may change in the workspace, and so is one whose role is `client`, who lets none in.
 *
 * The clients a person let in are theirs in whichever workspace: one let in to another workspace their browser knows
 * stands in the list too, after those of this one, with a grant from there as `id`. Each of theirs comes once, with
 * `places`, every workspace the browser knows with the client's rights in it, with `elsewhere: true` when it works in
 * others besides (`connectionPlaces.ts`, where both are changed), and with `key`, which stays the same while the client
 * moves, as `id` does not. A client that connected at a workspace's own address works there alone: it comes with
 * `alone: true` and none of these, and stands in no other workspace's list.
 */
import type { Hono } from 'hono';
import { afterKept } from '../application/afterSave.ts';
import { NotFoundError } from '../application/money.ts';
import { isMore } from '../application/knownWorkspaces.ts';
import type { Connection } from '../domain/access.ts';
import { isLetInBy } from '../domain/clientsSeen.ts';
import type { CopyHosts } from '../domain/copyHosts.ts';
import { json, withBody, type Bound, type Ctx } from './answering.ts';
import { invalid, isMalformed, MAX_BODY, rightsChange } from './bodies.ts';
import { clientRows } from './clientRows.ts';
import { clientHere, NOT_BY_ROLE } from './clientsHere.ts';
import { endedEverywhere, movedAs, type Asked } from './connectionPlaces.ts';
import { homeField } from './places.ts';
import type { ServedWorkspaces, Services } from './services.ts';
import { servicesIn } from './requestWorkspace.ts';
import { rightsIn } from './rights.ts';

/** A grant's id in a path: a UUID in the copy, any short id in tests. */
const GRANT = '/api/connections/:grant{[A-Za-z0-9-]{1,64}}';

/** Why a change of a client that was disconnected meanwhile, or never let in, is refused, as the page shows it. */
const NOT_CONNECTED = 'This client is not connected any more';

/** Why one who did not let a client in gives it no more rights. */
const NOT_THEIRS = 'Only the person who let this client in gives it more rights';

/**
 * Why the asker gives this client no more rights; null when they may.
 *
 * @security more rights for an AI client - only the person whose access it works with gives them, not whoever may change
 * the workspace's settings; a request that names nobody has the owner's rights, on a copy without sign-in
 */
function moreRefused(c: Ctx, client: Connection): string | null {
  if (rightsIn(c).isClient) return NOT_BY_ROLE;
  const email = c.get('signedIn')?.email ?? null;
  return email === null || isLetInBy(client, email) ? null : NOT_THEIRS;
}

/**
 * The client of the grant given the rights the body sets; null once it has them, else why the asker gives no more.
 *
 * @remarks
 * Rights it has already are not written again: what somebody else gave it meanwhile stays.
 */
async function rightsSet(c: Ctx, grant: string, text: string): Promise<Response | null> {
  const services: Services = servicesIn(c);
  const rights = rightsChange(text);
  const client = await clientHere(c, grant);
  if (rights === client.rights) return null;
  const refused = isMore(rights, client.rights) ? moreRefused(c, client) : null;
  if (refused !== null) return json(c, 403, { error: refused });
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

/** The connected clients, with 200. */
async function listed(asked: Asked): Promise<Response> {
  return json(asked.c, 200, { clients: await clientRows(asked), ...homeField(asked.c) });
}

/**
 * The connected clients after the change with 200, or what the page shows for a change that could not be made: what the
 * change answers itself, if anything.
 */
async function changed(asked: Asked, change: () => Promise<Response | null>): Promise<Response> {
  const { c } = asked;
  try {
    return (await change()) ?? (await afterKept(() => listed(asked)));
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid('change of rights', error) });
    if (error instanceof NotFoundError) return json(c, 404, { error: NOT_CONNECTED });
    throw error;
  }
}

/** The routes of Settings → Connections, in the workspace each request is served from. */
export function connectionRoutes(app: Hono<Bound>, served: ServedWorkspaces, hosts: CopyHosts): void {
  const asked = (c: Ctx): Asked => ({ c, served, hosts });
  app.get('/api/connections', (c) => listed(asked(c)));
  app.put(GRANT, (c) =>
    withBody(c, MAX_BODY, (text) => changed(asked(c), () => rightsSet(c, c.req.param('grant'), text))),
  );
  app.delete(GRANT, (c) => changed(asked(c), () => disconnected(c, c.req.param('grant'))));
  app.put(`${GRANT}/places`, (c) =>
    withBody(c, MAX_BODY, (text) => changed(asked(c), () => movedAs(asked(c), { grant: c.req.param('grant'), text }))),
  );
  app.delete(`${GRANT}/everywhere`, (c) => changed(asked(c), () => endedEverywhere(asked(c), c.req.param('grant'))));
}
