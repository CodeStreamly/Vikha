// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an exchange of a client's code puts an end to, and what of it goes on with the new tokens.
 *
 * @remarks
 * A client signed in anew keeps one connection. Where the code names the client and the same person, what stood ends.
 * The connections that stood there are replaced as a whole: their grants the code says nothing of were not shown to the
 * person, so the client works on there by the new connection, one grant in a workspace. A grant for another MCP entry
 * (a workspace's own address) stays with the tokens it has, since the new ones are not for it.
 */
import type { Grant, IssuedCode } from './access.ts';

/** What a grant that stands is weighed by. */
export type Standing = Pick<Grant, 'workspace' | 'connection' | 'resource' | 'connectedAt' | 'person'>;

/** The grants that end, and those of them started again in the new connection as they were. */
export interface Replaced<G> {
  readonly ended: readonly G[];
  readonly carried: readonly G[];
}

/** The last grant started in each workspace. */
function latestOfEach<G extends Standing>(grants: readonly G[]): readonly G[] {
  const inOrder = grants.toSorted((one, other) => one.connectedAt - other.connectedAt);
  return [...new Map(inOrder.map((grant) => [grant.workspace, grant])).values()];
}

/** What of the client's live grants the exchange of this code ends, and what it carries over. */
export function replacedBy<G extends Standing>(
  code: Pick<IssuedCode, 'resource' | 'places'>,
  live: readonly G[],
): Replaced<G> {
  const isNamed = (grant: G): boolean =>
    code.places.some(({ workspace, person }) => workspace === grant.workspace && person?.email === grant.person?.email);
  const named = live.filter(isNamed);
  const replaced = new Set(named.map((grant) => grant.connection));
  const rest = live.filter(
    (grant) => !isNamed(grant) && replaced.has(grant.connection) && grant.resource === code.resource,
  );
  const given = new Set(code.places.flatMap(({ workspace, rights }) => (rights === null ? [] : [workspace])));
  return { ended: [...named, ...rest], carried: latestOfEach(rest.filter(({ workspace }) => !given.has(workspace))) };
}
