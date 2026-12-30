// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What kind of failure an error of a pull is, in the core's words; the error's own text is never read. */
import { ZodError } from 'zod';
import type { PullState } from '../../application/ports.ts';
import { HttpStatusError, LongAnswerError } from '../http.ts';
import { PrivateAddressError } from '../publicAddress.ts';
import { EndlessListError } from './site.ts';

/** Why a pull failed, as the port names it; one that read a part did not fail with an error. */
type PullFailure = Exclude<NonNullable<PullState['failure']>, 'part'>;

/** None of the projects chosen is one the account may see. */
export class NoProjectError extends Error {
  override readonly name = 'NoProjectError';

  /** The error, naming neither the site nor the projects. */
  constructor() {
    super('None of the chosen projects is one the account may see');
  }
}

/** The kinds the site says by an answer's status; a search in a project it does not know is a 400. */
const BY_STATUS: ReadonlyMap<number, PullFailure> = new Map([
  [400, 'missing'],
  [401, 'signIn'],
  [403, 'access'],
  [404, 'missing'],
  [429, 'busy'],
]);

/** The kind an error answer is: any fault of the site itself is no answer. */
function ofStatus(status: number): PullFailure {
  return BY_STATUS.get(status) ?? (status >= 500 ? 'silent' : 'other');
}

/** Whether the look-up of the site's name ended with this code, as Node names one. */
function isLookUp(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

/**
 * Whether the request got no answer: given up on, its name not looked up now, a list without an end, or `fetch` failed,
 * which it says as a TypeError with its cause.
 */
function isUnanswered(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'TimeoutError' || error instanceof EndlessListError) return true;
  return isLookUp(error, 'EAI_AGAIN') || (error instanceof TypeError && error.cause !== undefined);
}

/**
 * Whether there is nothing of the workspace's at the address: no such name, one inside the copy's own network, or none
 * of the projects chosen.
 *
 * @security the names inside the copy's network - one that exists and one that does not are told in the same words
 */
function isNowhere(error: unknown): boolean {
  const isInside = error instanceof PrivateAddressError;
  return isInside || error instanceof NoProjectError || isLookUp(error, 'ENOTFOUND');
}

/** Whether the site answered what cannot be read: another shape, no JSON, or an answer too long. */
function isUnreadable(error: unknown): boolean {
  return error instanceof ZodError || error instanceof SyntaxError || error instanceof LongAnswerError;
}

/** The kind of failure this error of a pull is. */
export function failureOf(error: unknown): PullFailure {
  if (error instanceof HttpStatusError) return ofStatus(error.status);
  if (isNowhere(error)) return 'missing';
  if (isUnreadable(error)) return 'unreadable';
  return isUnanswered(error) ? 'silent' : 'other';
}
