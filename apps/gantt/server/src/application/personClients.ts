// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The AI clients let in from a browser: whose each connection is, where it works by what the browser knows, and when it
 * was connected and last used there.
 *
 * @security a client's connection beyond the workspace served - it is theirs whose live sign-in in this browser is of
 * the person who gave one of its live grants, in that very workspace; a sign-in that ran out is the browser's word alone
 */
import type { Connection, Grant, UsedGrant } from '../domain/access.ts';
import type { PersonIn, PlacesMove } from './accessPorts.ts';
import { grantIn, offersOf, type KnownWorkspace, type Offer } from './knownWorkspaces.ts';

/** A connection of the browser's own people, over the workspaces the browser knows. */
export interface PersonClient<G extends Grant = Grant> {
  /** Every live grant of it. */
  readonly grants: readonly G[];
  /** The first grant a live sign-in's person gave, which makes it theirs. */
  readonly proof: G;
  /** The grants given by who acts in each workspace the browser knows. */
  readonly given: readonly G[];
  /** Each workspace the browser knows, with what the client may do there. */
  readonly offers: readonly Offer[];
}

/** Who acts in each of these workspaces; none where nobody is named, on a copy without sign-in. */
export function actingIn(known: readonly KnownWorkspace[]): PlacesMove['known'] {
  return known.flatMap(({ row, by }) => (by === null ? [] : [{ workspace: row.id, person: by }]));
}

/** Who acts in a workspace by a live sign-in of the browser. */
export function livePeople(known: readonly KnownWorkspace[]): readonly PersonIn[] {
  const live = known.filter(({ row }) => !row.expired);
  return actingIn(live).map(({ workspace, person }) => ({ workspace, email: person.email }));
}

/** The connection with these live grants as its person's own; null when nobody signed in here now gave one of them. */
export function personClient<G extends Grant>(
  known: readonly KnownWorkspace[],
  grants: readonly G[],
): PersonClient<G> | null {
  const people = livePeople(known);
  const proof = grants.find(({ workspace, person }) =>
    people.some((one) => one.workspace === workspace && one.email === person?.email),
  );
  if (proof === undefined) return null;
  const given = known.flatMap((one) => grantIn(one, grants) ?? []);
  return { grants, proof, given, offers: offersOf(known, grants) };
}

/** Each connection of these live grants that is the browser's own people's, the first connected first. */
export function personClients<G extends Grant>(
  known: readonly KnownWorkspace[],
  grants: readonly G[],
): readonly PersonClient<G>[] {
  const connections = [...new Set(grants.map(({ connection }) => connection))];
  return connections.flatMap(
    (id) =>
      personClient(
        known,
        grants.filter(({ connection }) => connection === id),
      ) ?? [],
  );
}

/** The client as Settings lists it where it is not let into the workspace served: by the grant that makes it theirs. */
export function clientOf({ proof }: PersonClient<UsedGrant>): Connection {
  const { id, name, connectedAt, lastUsedAt, rights, resource, person } = proof;
  return { grant: id, name, connectedAt, lastUsedAt, rights, resource, person };
}

/** The client as first connected and last used in whichever workspace of these its people know it. */
export function spanned(client: Connection, { given }: PersonClient<UsedGrant>): Connection {
  const every = [client, ...given];
  const used = every.flatMap(({ lastUsedAt }) => lastUsedAt ?? []);
  return {
    ...client,
    connectedAt: Math.min(...every.map(({ connectedAt }) => connectedAt)),
    lastUsedAt: used.length === 0 ? null : Math.max(...used),
  };
}
