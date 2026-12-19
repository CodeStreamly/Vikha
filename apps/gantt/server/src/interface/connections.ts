// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes of Settings → Connections: the AI clients the copy is connected to, their rights, and disconnecting one.
 *
 * @remarks
 * `GET /api/connections` answers `{"clients": [...]}`, each with its grant as `id`, its name, when it was connected
 * and last used (ISO times, `lastUsedAt` null until it calls), its rights, and who allowed it (`allowedBy`, their
 * name and email; null for a grant from before grants carried a person, which works with the owner's access until
 * someone allows the client again). `PUT /api/connections/<id>` with
 * `{"rights": "read" | "propose"}` and `DELETE /api/connections/<id>` answer the list after the change; 404 when no
 * client is connected by that id, 400 for a body that is not a change of rights.
 */
import type { Hono } from 'hono';
import { NotFoundError } from '../application/money.ts';
import type { Connection } from '../domain/access.ts';
import { json, withBody, type Bound, type Ctx } from './answering.ts';
import { invalid, isMalformed, MAX_BODY, rightsChange } from './bodies.ts';
import type { Services } from './services.ts';

/** A grant's id in a path: a UUID in the copy, any short id in tests. */
const GRANT = '/api/connections/:grant{[A-Za-z0-9-]{1,64}}';

/** A moment in seconds as an ISO time. */
function isoOf(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/** A connected client as the page gets it. */
function shown(client: Connection): Record<string, unknown> {
  const lastUsedAt = client.lastUsedAt === null ? null : isoOf(client.lastUsedAt);
  return {
    id: client.grant,
    name: client.name,
    connectedAt: isoOf(client.connectedAt),
    lastUsedAt,
    rights: client.rights,
    allowedBy: client.person,
  };
}

/** The connected clients after the change with 200, or what the page shows for a change that could not be made. */
async function changed(c: Ctx, services: Services, change: () => Promise<void>): Promise<Response> {
  try {
    await change();
    return json(c, 200, { clients: (await services.connections.list()).map(shown) });
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: invalid('change of rights', error) });
    if (error instanceof NotFoundError) return json(c, 404, { error: `no connected client ${error.message}` });
    throw error;
  }
}

/** The routes of Settings → Connections. */
export function connectionRoutes(app: Hono<Bound>, services: Services): void {
  const { connections } = services;
  app.get('/api/connections', async (c) => changed(c, services, () => Promise.resolve()));
  app.put(GRANT, (c) =>
    withBody(c, MAX_BODY, (text) =>
      changed(c, services, () => connections.change(c.req.param('grant'), rightsChange(text))),
    ),
  );
  app.delete(GRANT, (c) => changed(c, services, () => connections.revoke(c.req.param('grant'))));
}
