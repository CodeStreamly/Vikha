// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for invitations, invented: Omar invited to Acme by Dana, and fakes of the server's invitations.
 */
import type { TeamMember } from '../src/application/teamPorts.ts';
import type { Invited as Asked } from '../../design-system/index.d.ts';
import type { InvitationServer, Invited, OpenInvitation } from '../src/application/invitation.ts';
import { RolesHeld, type RolesReading } from '../src/application/rolesKept.ts';
import type { WaitingInvitation, WaitingInvitationSource } from '../src/application/waitingInvitations.ts';
import { fakeNamedCall } from './calls.ts';
import { makeEmail } from './fixtures.ts';

/** A member as they are told, for a test whose changes say no roles. */
export const asTold: RolesReading = {
  ...{ kept: (member) => member, KINDS: [] },
  ...{ isClients: () => false, held: new RolesHeld() },
};

/** Omar's invitation to Acme as a member, sent by Dana; `over` changes some of it. */
export function makeOpenInvitation(over: Partial<OpenInvitation> = {}): OpenInvitation {
  return { workspace: 'Acme', email: makeEmail('omar'), role: 'member', by: 'Dana', ...over };
}

/** Omar as the server keeps him once invited: off the team, a member; `over` changes some of it. */
export function makeInvitedMember(over: Partial<TeamMember> = {}): TeamMember {
  return { email: makeEmail('omar'), person: null, role: 'member', access: {}, state: 'invited', ...over };
}

/** What «Invite» sends for these addresses: members of every project, with no exception; `over` changes some of it. */
export function makeAsked(emails: readonly string[], over: Partial<Asked> = {}): Asked {
  const roles = [{ role: 'member', projects: 'all' as const }];
  return { emails: [...emails], role: 'member', roles, except: [], ...over };
}

/** The link the server made for Omar, shown once. */
export const LINK = 'https://vikha.local/invite#token-1';

/** How the fake answers each call: an Error refuses it. */
interface Answers {
  readonly invite?: Error;
  readonly read?: Error;
  readonly accept?: Error;
}

/**
 * A fake of the server's invitations: Omar's invited, read and joined with, or refused as `answers` says; each call
 * kept in `steps`.
 */
export function fakeInvitations(answers: Answers = {}): {
  readonly server: InvitationServer;
  readonly steps: string[];
} {
  const steps: string[] = [];
  const told = async <T>(step: string, answer: T, refusal: Error | undefined): Promise<T> => {
    const { names, call } = fakeNamedCall(refusal ?? null);
    const done = call(step);
    steps.push(...names);
    await done;
    return answer;
  };
  const invited = (email: string, given: Partial<TeamMember>): Invited => ({
    member: makeInvitedMember({ email, ...given }),
    link: LINK,
    until: '2026-12-10',
  });
  const server: InvitationServer = {
    invite: ({ name, email, given }) =>
      told(`invite ${name} ${email} ${JSON.stringify(given)}`, invited(email, given ?? {}), answers.invite),
    read: (token) => told(`read ${token ?? 'the one kept'}`, makeOpenInvitation(), answers.read),
    accept: () => told('accept', undefined, answers.accept),
  };
  return { server, steps };
}

/** Omar's invitation to Acme as it waits on the list for him, sent by Dana; `over` changes some of it. */
export function makeWaitingInvitation(over: Partial<WaitingInvitation> = {}): WaitingInvitation {
  return { workspace: { id: 'ws-1', name: 'Acme' }, logo: null, by: 'Dana', email: makeEmail('omar'), ...over };
}

/**
 * How the fake of the waiting invitations answers: its list (an Error refuses it), an accept's refusal, the address
 * opened.
 */
interface WaitingAnswers {
  readonly list?: readonly WaitingInvitation[] | Error;
  readonly refusal?: Error;
  /** The address the workspace accepted opens at; none unless given. */
  readonly url?: string;
}

/** A fake of the invitations that wait for whoever is signed in: each read and accept kept in `steps`. */
export function fakeWaiting(
  { list = [], refusal, url }: WaitingAnswers = {},
  steps: string[] = [],
): { readonly source: WaitingInvitationSource; readonly steps: string[] } {
  const source: WaitingInvitationSource = {
    list: () => {
      steps.push('read invitations');
      return list instanceof Error ? Promise.reject(list) : Promise.resolve(list);
    },
    accept: ({ workspace, email }) => {
      steps.push(`accept ${workspace.id} for ${email}`);
      return refusal === undefined ? Promise.resolve(url ?? null) : Promise.reject(refusal);
    },
  };
  return { source, steps };
}
