// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for signing in, invented: the person a session names.
 */
import type { SignedInHere } from '../src/presentation/signedIn.ts';
import type { SignedInPerson } from '../src/application/session.ts';
import { makeEmail } from './fixtures.ts';

/** Dana signed in, who is dev-1 in the team and the workspace's owner; `over` changes some of it. */
export function makeSignedInPerson(over: Partial<SignedInPerson> = {}): SignedInPerson {
  return { name: 'Dana Reyes', email: makeEmail(), member: 'dev-1', role: 'owner', ...over };
}

/** Dana signed in at vikha.local as the team's dev-1 and the workspace's owner, with a sign-out that does nothing. */
export function makeSignedInHere(over: Partial<SignedInHere> = {}): SignedInHere {
  return {
    member: 'dev-1',
    email: makeEmail(),
    role: 'owner',
    place: 'vikha.local',
    onSignOut: () => undefined,
    ...over,
  };
}
