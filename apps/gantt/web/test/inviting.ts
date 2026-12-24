// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for invitations, invented: Omar invited to Acme by Dana, and a fake of the server's invitations.
 */
import type { WorkspaceMember } from '@vikha/domain';
import type { InvitationServer, Invited, OpenInvitation } from '../src/application/invitation.ts';
import { fakeNamedCall } from './calls.ts';
import { makeEmail } from './fixtures.ts';

/** Omar's invitation to Acme as a member, sent by Dana; `over` changes some of it. */
export function makeOpenInvitation(over: Partial<OpenInvitation> = {}): OpenInvitation {
  return { workspace: 'Acme', email: makeEmail('omar'), role: 'member', by: 'Dana', ...over };
}

/** Omar as the server keeps him once invited: off the team, a member; `over` changes some of it. */
export function makeInvitedMember(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return { email: makeEmail('omar'), person: null, role: 'member', access: {}, state: 'invited', ...over };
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
  const invited = (email: string): Invited => ({
    member: makeInvitedMember({ email }),
    link: LINK,
    until: '2026-12-10',
  });
  const server: InvitationServer = {
    invite: ({ name, email, role }) => told(`invite ${name} ${email} ${role}`, invited(email), answers.invite),
    read: (token) => told(`read ${token ?? 'the one kept'}`, makeOpenInvitation(), answers.read),
    accept: () => told('accept', undefined, answers.accept),
  };
  return { server, steps };
}
