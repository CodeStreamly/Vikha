// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's connected AI clients (`GET /api/connections`, `PUT` and `DELETE /api/connections/<id>`,
 * `apps/gantt/server/src/interface/connections.ts`) as the page's ConnectionsStore.
 *
 * @remarks
 * Every answer is `{"clients": [...]}`, the clients after the call; an answer holding a client the page cannot read is
 * refused whole.
 */
import type { ClientRights, Connection, ConnectionsStore } from '../application/ports.ts';
import { fieldOf, jsonRequest, listedIn, readRequest } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The name of who allowed the client a value holds; null when the server names nobody, or not to this person. */
function allowedByOf(value: unknown): string | null {
  const name = fieldOf(fieldOf(value, 'allowedBy'), 'name');
  return typeof name === 'string' ? name : null;
}

/** The client a value holds, when every field is there with its type. */
function connectionOf(value: unknown): Connection | null {
  const [id, name, connectedAt, lastUsedAt, rights] = ['id', 'name', 'connectedAt', 'lastUsedAt', 'rights'].map((key) =>
    fieldOf(value, key),
  );
  const isTimed = typeof connectedAt === 'string' && (typeof lastUsedAt === 'string' || lastUsedAt === null);
  if (typeof id !== 'string' || typeof name !== 'string' || !isTimed) return null;
  if (rights !== 'read' && rights !== 'propose') return null;
  return { id, name, connectedAt, lastUsedAt, rights, allowedBy: allowedByOf(value) };
}

/** The clients of a reply, each with only the fields the page reads; rejects with the server's reason, or the status when the answer is not one. */
const clientsOf = async (reply: Reply): Promise<readonly Connection[]> => listedIn(reply, 'clients', connectionOf);

/** The path of one connected client. */
const pathOf = (id: string): string => `/api/connections/${encodeURIComponent(id)}`;

/** GET lists the clients, PUT changes a client's rights, DELETE disconnects it. */
export function httpConnections(fetchFn: Fetch<'GET' | 'PUT' | 'DELETE'>): ConnectionsStore {
  return {
    list: async () => clientsOf(await fetchFn('/api/connections', readRequest('GET'))),
    change: async (id: string, rights: ClientRights) =>
      clientsOf(await fetchFn(pathOf(id), jsonRequest('PUT', { rights }))),
    revoke: async (id: string) => clientsOf(await fetchFn(pathOf(id), readRequest('DELETE'))),
  };
}
