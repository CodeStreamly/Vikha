// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's connected AI clients (`GET /api/connections`, `PUT` and `DELETE /api/connections/<id>`, its
 * `/places` and `/everywhere`, `apps/gantt/server/src/interface/connections.ts`) as the page's ConnectionsStore.
 *
 * @remarks
 * Every answer is `{"clients": [...]}`, the clients after the call, with `home`, the copy's own address, when it is asked
 * at a workspace's; an answer holding a client the page cannot read is
 * refused whole. A client the person let in themselves says every workspace this browser knows (`places`), what it is
 * known by while it moves (`key`), and whether it
 * works in others besides (`elsewhere`); one that connected at the workspace's own address says `alone` instead. A move that does not hold any more is answered 409 with the places as they are, a
 * {@link PlacesChangedError}.
 */
import {
  PlacesChangedError,
  type ClientMove,
  type ConnectedClients,
  type ConnectionsStore,
} from '../application/connections.ts';
import type { ClientRights, Connection } from '../application/ports.ts';
import { CHANGED, placesIn } from './clientPlaces.ts';
import { bodyOf, fieldOf, jsonRequest, listedIn, readRequest, textOf } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The name of who allowed the client a value holds; null when the server names nobody, or not to this person. */
function allowedByOf(value: unknown): string | null {
  const name = fieldOf(fieldOf(value, 'allowedBy'), 'name');
  return typeof name === 'string' ? name : null;
}

/** Where the client a value holds works, and its key, for whoever let it in; nothing when the server does not tell. */
function placedOf(value: unknown): Pick<Connection, 'key' | 'places' | 'elsewhere' | 'alone'> {
  const [places, key] = [placesIn(value, 'places'), textOf(value, 'key')];
  if (places === null) return fieldOf(value, 'alone') === true ? { alone: true } : {};
  return {
    ...(key === null ? {} : { key }),
    places,
    ...(fieldOf(value, 'elsewhere') === true ? { elsewhere: true } : {}),
  };
}

/** The client a value holds, when every field is there with its type. */
function connectionOf(value: unknown): Connection | null {
  const [id, name, connectedAt, lastUsedAt, rights] = ['id', 'name', 'connectedAt', 'lastUsedAt', 'rights'].map((key) =>
    fieldOf(value, key),
  );
  const isTimed = typeof connectedAt === 'string' && (typeof lastUsedAt === 'string' || lastUsedAt === null);
  if (typeof id !== 'string' || typeof name !== 'string' || !isTimed) return null;
  if (rights !== 'read' && rights !== 'propose') return null;
  return { id, name, connectedAt, lastUsedAt, rights, allowedBy: allowedByOf(value), ...placedOf(value) };
}

/** What a reply says, each client with only the fields the page reads; rejects with the server's reason, or the status when the answer is not one. */
async function clientsOf(reply: Reply): Promise<ConnectedClients> {
  const body = reply.json();
  const read = { ok: reply.ok, status: reply.status, json: () => body };
  return { clients: await listedIn(read, 'clients', connectionOf), home: textOf(await body, 'home') };
}

/** The clients after a move; rejects with the places as they are when it does not hold any more. */
async function movedOf(reply: Reply): Promise<ConnectedClients> {
  const body = await bodyOf(reply);
  const places = reply.status === CHANGED ? placesIn(body, 'places') : null;
  if (places !== null) throw new PlacesChangedError(String(fieldOf(body, 'error')), places);
  return clientsOf({ ok: reply.ok, status: reply.status, json: () => Promise.resolve(body) });
}

/** The path of one connected client. */
const pathOf = (id: string): string => `/api/connections/${encodeURIComponent(id)}`;

/** GET lists the clients, PUT changes a client's rights or its workspaces, DELETE disconnects it here or everywhere. */
export function httpConnections(fetchFn: Fetch<'GET' | 'PUT' | 'DELETE'>): ConnectionsStore {
  return {
    list: async () => clientsOf(await fetchFn('/api/connections', readRequest('GET'))),
    change: async (id: string, rights: ClientRights) =>
      clientsOf(await fetchFn(pathOf(id), jsonRequest('PUT', { rights }))),
    move: async (id: string, { workspaces, was }: ClientMove) =>
      movedOf(await fetchFn(`${pathOf(id)}/places`, jsonRequest('PUT', { workspaces, was }))),
    end: async (id: string) => clientsOf(await fetchFn(`${pathOf(id)}/everywhere`, readRequest('DELETE'))),
    revoke: async (id: string) => clientsOf(await fetchFn(pathOf(id), readRequest('DELETE'))),
  };
}
