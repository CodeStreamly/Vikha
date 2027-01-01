// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an exchange of a client's code puts an end to, and what of it goes on with the new tokens.
 *
 * @remarks
 * Where the code names the client and the same person, what stood ends, and the connections that stood there are
 * replaced. Of what else they gave, the grants of the people the code lets the client in for were not shown to them, so
 * the client works on there by the new connection, one grant in a workspace. Two kinds stay with the tokens they have:
 * a grant for another MCP entry (a workspace's own address), since the new tokens are not for it, and a grant of
 * anybody else, whom the code does not name as letting the client in: they may be signed in no more.
 *
 * @security the workspaces a client signed in anew works in - only those given by the people who stand in its code with
 *   rights, which a place has only through a live sign-in (`application/knownWorkspaces.ts`); on a copy without
 *   sign-in, where nobody is named, those given by nobody
 */
import type { Grant, IssuedCode } from './access.ts';

/** What a grant that stands is weighed by. */
export type Standing = Pick<Grant, 'workspace' | 'connection' | 'resource' | 'connectedAt' | 'person'>;

/** The grants that end, and those of them started again in the new connection as they were. */
interface Replaced<G> {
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
  const givenAt = code.places.filter(({ rights }) => rights !== null);
  const givers = new Set(givenAt.map(({ person }) => person?.email));
  const isTheirs = (grant: G): boolean => replaced.has(grant.connection) && givers.has(grant.person?.email);
  const rest = live.filter((grant) => !isNamed(grant) && isTheirs(grant) && grant.resource === code.resource);
  const given = new Set(givenAt.map(({ workspace }) => workspace));
  return { ended: [...named, ...rest], carried: latestOfEach(rest.filter(({ workspace }) => !given.has(workspace))) };
}
