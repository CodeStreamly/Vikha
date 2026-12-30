// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rows of Settings → Connections: the workspace's own AI clients as the person is shown them, then those they let in
 * to other workspaces their browser knows; what a row holds is told in `connections.ts`.
 */
import type { Connections } from '../application/connections.ts';
import { clientOf, livePeople, personClients, spanned, type PersonClient } from '../application/personClients.ts';
import type { Connection, UsedGrant } from '../domain/access.ts';
import { isSeatTold } from '../domain/seatsSeen.ts';
import type { Ctx } from './answering.ts';
import { clientsHere } from './clientsHere.ts';
import { isAlone, placesOf, type Asked } from './connectionPlaces.ts';
import { knownIn } from './heldSignIns.ts';
import { servicesIn } from './requestWorkspace.ts';
import { rightsIn } from './rights.ts';

/** A moment in seconds as an ISO time. */
function isoOf(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/**
 * A connected client as the page gets it.
 *
 * @security one who is told of the person who allowed the client (`domain/seatsSeen.ts`) - that person's name and email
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

/** The connections let in from this browser, each over the workspaces it knows. */
async function letInHere({ c, served }: Asked): Promise<readonly PersonClient<UsedGrant>[]> {
  const connections: Connections = servicesIn(c).connections;
  const known = await knownIn(c, served);
  return personClients(known, await connections.letInBy(livePeople(known)));
}

/** The request the rows answer, and whom it is told of. */
interface Rowing {
  readonly c: Ctx;
  readonly isTold: Naming;
}

/** Whether the person who asks is told who has this address. */
type Naming = (email: string) => boolean;

/** Whom of the workspace the person who asks is told of, by their addresses. */
async function namingIn(c: Ctx): Promise<Naming> {
  const members = await servicesIn(c).team.members();
  const placeOf = new Map(members.map(({ email, person }) => [email.toLowerCase(), person]));
  return (email) => isSeatTold(rightsIn(c), { email, person: placeOf.get(email.toLowerCase()) ?? null });
}

/** The row of a client; of one let in from this browser, with its key, its times and its workspaces over all it knows. */
function rowOf({ c, isTold }: Rowing, client: Connection, theirs?: PersonClient<UsedGrant>): Record<string, unknown> {
  const isPersonSeen = isTold(client.person?.email ?? '');
  if (theirs === undefined) return shown(client, isPersonSeen);
  return { ...shown(spanned(client, theirs), isPersonSeen), key: theirs.proof.connection, ...placesOf(c, theirs) };
}

/** The rows of the list, in its order. */
export async function clientRows(asked: Asked): Promise<readonly Record<string, unknown>[]> {
  const { c, hosts } = asked;
  const [here, theirs] = [await clientsHere(c), await letInHere(asked)];
  const rowing = { c, isTold: await namingIn(c) };
  const rows = here.map((client) => {
    if (isAlone(hosts, client.resource)) return { ...rowOf(rowing, client), alone: true };
    const own = theirs.find(({ grants }) => grants.some(({ id }) => id === client.grant));
    return rowOf(rowing, client, own);
  });
  const listed = new Set(here.map(({ grant }) => grant));
  const beyond = theirs.filter(({ grants, proof }) => {
    return !isAlone(hosts, proof.resource) && !grants.some(({ id }) => listed.has(id));
  });
  return [...rows, ...beyond.map((one) => rowOf(rowing, clientOf(one), one))];
}
