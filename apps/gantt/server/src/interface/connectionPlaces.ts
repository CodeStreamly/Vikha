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
 * body that is no such change. `DELETE /api/connections/<id>/everywhere` ends the connection in every workspace. Both
 * answer the list after the change as the other routes do, 403 to anybody but the person who let the client in, and 404
 * when no client is connected by that id.
 *
 * @security the person who let the client in, by the address they are signed in with - its other workspaces; whoever
 * manages the workspace's clients is told of none
 */
import { z } from 'zod';
import type { Connections } from '../application/connections.ts';
import { NotFoundError } from '../application/money.ts';
import { isMoveGiven, offersOf, type KnownWorkspace, type Offer } from '../application/knownWorkspaces.ts';
import type { Connection, Grant } from '../domain/access.ts';
import { json, type Ctx } from './answering.ts';
import { CHANGED, CHOICE, placesIn, shownPlace } from './clientPlaces.ts';
import { knownIn } from './heldSignIns.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { ServedWorkspaces } from './services.ts';

/** Why somebody else's client is left as it is beyond this workspace. */
const NOT_THEIRS = 'Only the person who let this client in changes where else it works';

/** A move of a client: the workspaces it works in from now on, and those the page showed it in. */
const MOVE = z.object({ workspaces: CHOICE, was: CHOICE }).strict();

/** A client's connection as its person is told it: its grants, and each workspace the browser knows. */
interface Reached {
  readonly grants: readonly Grant[];
  readonly offers: readonly Offer[];
}

/** Whether the person signed in let this client in; nobody did on a copy without sign-in. */
function isTheirs(c: Ctx, client: Connection): boolean {
  const email = c.get('signedIn')?.email.toLowerCase();
  return email !== undefined && client.person?.email === email;
}

/** The connection of this grant among these grants, over the workspaces the browser knows. */
function reachedBy(grant: string, grants: readonly Grant[], known: readonly KnownWorkspace[]): Reached {
  const connection = grants.find(({ id }) => id === grant)?.connection;
  const own = grants.filter((one) => one.connection === connection);
  return { grants: own, offers: offersOf(known, own) };
}

/** What the client's row says of its other workspaces: each one the browser knows, and whether there are more. */
function placesOf({ grants, offers }: Reached): Record<string, unknown> {
  const isElsewhere = grants.length > offers.filter(({ rights }) => rights !== null).length;
  return { places: offers.map(shownPlace), ...(isElsewhere ? { elsewhere: true } : {}) };
}

/** What each of these clients' rows says of its other workspaces, by its grant; only those the person let in. */
export async function placesOfTheirs(
  c: Ctx,
  served: ServedWorkspaces,
  clients: readonly Connection[],
): Promise<ReadonlyMap<string, Record<string, unknown>>> {
  const theirs = clients.filter((client) => isTheirs(c, client)).map((client) => client.grant);
  if (theirs.length === 0) return new Map();
  const connections: Connections = servicesIn(c).connections;
  const [grants, known] = [await connections.beside(theirs), await knownIn(c, served)];
  return new Map(theirs.map((grant) => [grant, placesOf(reachedBy(grant, grants, known))]));
}

/**
 * The connection of this client, over what the browser knows, for the person who let it in; else their refusal.
 *
 * @throws NotFoundError when no client is connected by this grant here.
 */
async function theirOwn(
  c: Ctx,
  served: ServedWorkspaces,
  grant: string,
): Promise<(Reached & { readonly connection: string }) | Response> {
  const connections: Connections = servicesIn(c).connections;
  const client = (await connections.list()).find((one) => one.grant === grant);
  if (client === undefined) throw new NotFoundError(grant);
  if (!isTheirs(c, client)) return json(c, 403, { error: NOT_THEIRS });
  const reached = reachedBy(grant, await connections.beside([grant]), await knownIn(c, served));
  const [first] = reached.grants;
  if (first === undefined) throw new NotFoundError(grant);
  return { ...reached, connection: first.connection };
}

/** The client moved as the body asks; null once it is, else what is answered. */
export async function movedAs(
  c: Ctx,
  served: ServedWorkspaces,
  { grant, text }: { readonly grant: string; readonly text: string },
): Promise<Response | null> {
  const asked = MOVE.parse(JSON.parse(text));
  const [was, to] = [placesIn(asked.was), placesIn(asked.workspaces)];
  const reached = await theirOwn(c, served, grant);
  if (reached instanceof Response) return reached;
  const known = reached.offers.flatMap(({ row, by }) => (by === null ? [] : [{ workspace: row.id, person: by }]));
  const { connection } = reached;
  const connections: Connections = servicesIn(c).connections;
  const isMoved = isMoveGiven(reached.offers, { was, to }) && (await connections.move({ connection, known, was, to }));
  if (isMoved) return null;
  const fresh = await theirOwn(c, served, grant);
  return fresh instanceof Response ? fresh : json(c, 409, { ...CHANGED, places: fresh.offers.map(shownPlace) });
}

/** The client's whole connection ended; null once it is, else what is answered. */
export async function endedEverywhere(c: Ctx, served: ServedWorkspaces, grant: string): Promise<Response | null> {
  const reached = await theirOwn(c, served, grant);
  if (reached instanceof Response) return reached;
  const connections: Connections = servicesIn(c).connections;
  await connections.end(reached.connection);
  return null;
}
