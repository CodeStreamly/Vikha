// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The copy's own sign-in in the server's answer, taken only when every field of its shape is there with its type. */
import type {
  CopySignIn,
  CopySignInState,
  FailedTrial,
  PassedTrial,
  SignInAudience,
  TrialFailureKind,
} from '@vikha/domain';
import { fieldOf, isTextOrNull, oneOf, textOf } from './serverAnswer.ts';

const STATES: readonly CopySignInState[] = ['none', 'saved', 'on', 'failed', 'unreadable'];
const AUDIENCES: readonly SignInAudience[] = ['company', 'anyone'];
const KINDS: readonly TrialFailureKind[] = [
  ...(['cancelled', 'wrongSecret', 'otherCompany'] as const),
  ...(['unaccepted', 'otherAccount', 'failed'] as const),
];

/** What a value holds, as `read` takes it, null for none; undefined when it cannot be taken. */
function heldIn<T>(value: unknown, read: (value: unknown) => T | null): T | null | undefined {
  return value === null ? null : (read(value) ?? undefined);
}

/** Who passed the trial, as a value says. */
function passedOf(value: unknown): PassedTrial | null {
  const [domain, at] = [fieldOf(value, 'domain'), textOf(value, 'at')];
  const [name, email] = [textOf(value, 'name'), textOf(value, 'email')];
  if (at === null || !isTextOrNull(domain)) return null;
  return name === null || email === null ? null : { name, email, domain, at };
}

/** How the trial failed, as a value says. */
function failedOf(value: unknown): FailedTrial | null {
  const [kind, reason] = [oneOf(KINDS, fieldOf(value, 'kind')), textOf(value, 'reason')];
  const at = textOf(value, 'at');
  if (kind === null || at === null) return null;
  return reason === null ? null : { kind, reason, at };
}

/** The client in use, as a value says. */
function usedOf(value: unknown): NonNullable<CopySignIn['inUse']> | null {
  const [clientId, audience] = [textOf(value, 'clientId'), oneOf(AUDIENCES, fieldOf(value, 'audience'))];
  const [isOnTrial, isUnreadable] = [fieldOf(value, 'isOnTrial'), fieldOf(value, 'isUnreadable')];
  if (clientId === null || audience === null) return null;
  if (typeof isOnTrial !== 'boolean' || typeof isUnreadable !== 'boolean') return null;
  return { clientId, audience, isOnTrial, isUnreadable };
}

/** The other ways in, as a value says. */
function waysOf(value: unknown): CopySignIn['otherWays'] | null {
  const [byName, company] = [fieldOf(value, 'byName'), fieldOf(value, 'company')];
  return typeof byName !== 'boolean' || typeof company !== 'boolean' ? null : { byName, company };
}

/** The client shown and who saved it, as a value says. */
function clientOf(value: unknown): Pick<CopySignIn, 'state' | 'clientId' | 'audience' | 'setBy' | 'setAt'> | null {
  const state = oneOf(STATES, fieldOf(value, 'state'));
  const audience = heldIn(fieldOf(value, 'audience'), (one) => oneOf(AUDIENCES, one));
  const [clientId, setBy, setAt] = [fieldOf(value, 'clientId'), fieldOf(value, 'setBy'), fieldOf(value, 'setAt')];
  if (state === null || audience === undefined) return null;
  if (!isTextOrNull(clientId) || !isTextOrNull(setBy) || !isTextOrNull(setAt)) return null;
  return { state, clientId, audience, setBy, setAt };
}

/** How its trials went and which one is in use, as a value says. */
function trialsOf(value: unknown): Pick<CopySignIn, 'tested' | 'failure' | 'inUse'> | null {
  const tested = heldIn(fieldOf(value, 'tested'), passedOf);
  const failure = heldIn(fieldOf(value, 'failure'), failedOf);
  const inUse = heldIn(fieldOf(value, 'inUse'), usedOf);
  return tested === undefined || failure === undefined || inUse === undefined ? null : { tested, failure, inUse };
}

/** The copy's sign-in a value holds; null when it is not one, or is `on` with nobody who passed its trial. */
export function copySignInOf(value: unknown): CopySignIn | null {
  const [client, trials, otherWays] = [clientOf(value), trialsOf(value), waysOf(fieldOf(value, 'otherWays'))];
  const [redirect, willLinkOwner] = [textOf(value, 'redirect'), fieldOf(value, 'willLinkOwner')];
  if (client === null || trials === null || otherWays === null) return null;
  if (client.state === 'on' && trials.tested === null) return null;
  if (redirect === null || typeof willLinkOwner !== 'boolean') return null;
  return { ...client, ...trials, redirect, willLinkOwner, otherWays };
}
