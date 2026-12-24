// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What kind of failure an error of a pull is, in the core's words; the error's own text is never read. */
import { ZodError } from 'zod';
import type { PullState } from '../../application/ports.ts';
import { HttpStatusError } from '../http.ts';
import { PrivateAddressError } from '../publicAddress.ts';

/** Why a pull failed, as the port names it. */
type PullFailure = NonNullable<PullState['failure']>;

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

/** Whether the request got no answer: given up on, or `fetch` failed, which it says as a TypeError with its cause. */
function isUnanswered(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'TimeoutError' || (error instanceof TypeError && error.cause !== undefined);
}

/** The kind of failure this error of a pull is. */
export function failureOf(error: unknown): PullFailure {
  if (error instanceof HttpStatusError) return ofStatus(error.status);
  if (error instanceof PrivateAddressError) return 'missing';
  if (error instanceof ZodError || error instanceof SyntaxError) return 'unreadable';
  return isUnanswered(error) ? 'silent' : 'other';
}
