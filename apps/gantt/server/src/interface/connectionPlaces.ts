// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a connected AI client works beyond the workspace served, for the person who let it in: told, changed as a whole
 * and ended everywhere.
 *
 * @remarks
 * `PUT /api/connections/<id>/places` with `{"workspaces": [{"id", "rights"}], "was": [{"id", "rights"}]}` moves the
 * client's connection to that set of the workspaces the browser knows, all at once or not at all; `was` is the set the
 * page showed. The rest of the connection stays. A workspace is taken out, or given fewer rights, without its sign-in;
 * one added or given more needs it live. 409 `{"error", "kind": "changed", "places"}` with the rows as they are, and
 * nothing changed, when a workspace may not be given by now or the client stood elsewhere than `was` says; 400 for a
 * body that is no such change, and 403 for a client that connected at a workspace's own address, which works there
 * alone. `DELETE /api/connections/<id>/everywhere` ends the connection in every workspace. Both answer the list after
 * the change as the other routes do, whichever workspace is served and wherever the client works,
 * 403 to who manages the workspace's clients and did not let this one in, and 404 when the person is shown no client by
 * that id.
 *
 * @security the person who let the client in, by a live sign-in of the browser (`personClients.ts`) - its other
 * workspaces; whoever manages the workspace's clients is told of none
 */
import { z } from 'zod';
import type { Connections } from '../application/connections.ts';
import { NotFoundError } from '../application/money.ts';
import { isMoveGiven } from '../application/knownWorkspaces.ts';
import { personClient, type PersonClient } from '../application/personClients.ts';
import type { CopyHosts } from '../domain/copyHosts.ts';
import { json, type Ctx } from './answering.ts';
import { CHANGED, CHOICE, placesIn, shownPlaces } from './clientPlaces.ts';
import { clientHere } from './clientsHere.ts';
import { knownIn } from './heldSignIns.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { ServedWorkspaces } from './services.ts';

/** Why somebody else's client is left as it is beyond this workspace. */
const NOT_THEIRS = 'Only the person who let this client in changes where else it works';

/** Why a client that connected at a workspace's own address is let into no other. */
const ALONE = 'This client is connected at the address of one workspace and works there alone';

/** A move of a client: the workspaces it works in from now on, and those the page showed it in. */
const MOVE = z.object({ workspaces: CHOICE, was: CHOICE }).strict();

/** What is asked of a workspace's clients, on a copy with these host names. */
export interface Asked {
  readonly c: Ctx;
  readonly served: ServedWorkspaces;
  readonly hosts: CopyHosts;
}

/** Whether a client that connected at this entry works in one workspace alone: the entry is at a workspace's own address. */
export function isAlone(hosts: CopyHosts, resource: string): boolean {
  return (hosts.placeOf(new URL(resource).hostname)?.address ?? null) !== null;
}

/** What the client's row says of its other workspaces: each one the browser knows, and whether there are more. */
export function placesOf(c: Ctx, { grants, offers }: PersonClient): Record<string, unknown> {
  const isElsewhere = grants.length > offers.filter(({ rights }) => rights !== null).length;
  return { places: shownPlaces(c, offers), ...(isElsewhere ? { elsewhere: true } : {}) };
}

/**
 * The connection of this client, over what the browser knows, for the person who let it in; else their refusal.
 *
 * @throws NotFoundError when the person is shown no client by this grant.
 */
async function theirOwn({ c, served }: Asked, grant: string): Promise<PersonClient | Response> {
  const connections: Connections = servicesIn(c).connections;
  const grants = await connections.beside([grant]);
  if (grants.length === 0) throw new NotFoundError(grant);
  const theirs = personClient(await knownIn(c, served), grants);
  if (theirs !== null) return theirs;
  await clientHere(c, grant);
  return json(c, 403, { error: NOT_THEIRS });
}

/** The client moved as the body asks; null once it is, else what is answered. */
export async function movedAs(
  asking: Asked,
  { grant, text }: { readonly grant: string; readonly text: string },
): Promise<Response | null> {
  const { c, hosts } = asking;
  const asked = MOVE.parse(JSON.parse(text));
  const [was, to] = [placesIn(asked.was), placesIn(asked.workspaces)];
  const reached = await theirOwn(asking, grant);
  if (reached instanceof Response) return reached;
  const { connection, resource } = reached.proof;
  if (isAlone(hosts, resource)) return json(c, 403, { error: ALONE });
  const known = reached.offers.flatMap(({ row, by }) => (by === null ? [] : [{ workspace: row.id, person: by }]));
  const connections: Connections = servicesIn(c).connections;
  const isMoved = isMoveGiven(reached.offers, { was, to }) && (await connections.move({ connection, known, was, to }));
  if (isMoved) return null;
  const fresh = await theirOwn(asking, grant);
  return fresh instanceof Response ? fresh : json(c, 409, { ...CHANGED, places: shownPlaces(c, fresh.offers) });
}

/** The client's whole connection ended; null once it is, else what is answered. */
export async function endedEverywhere(asking: Asked, grant: string): Promise<Response | null> {
  const reached = await theirOwn(asking, grant);
  if (reached instanceof Response) return reached;
  const connections: Connections = servicesIn(asking.c).connections;
  await connections.end(reached.proof.connection);
  return null;
}
