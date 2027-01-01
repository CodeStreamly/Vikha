// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change's refusals as answers: a malformed body 400, a person not allowed 403, one who does not see every project a
 * change of what all projects share 403, one who is let in no more once a wait is over 403, a workspace's address not
 * available 409 `{"error", "field": "address"}`, a refused change 422.
 */
import { NoLongerInError } from '../application/author.ts';
import { RefusedError } from '../domain/recording.ts';
import { OutOfReachError } from '../domain/seen.ts';
import { AddressTakenError } from '../domain/workspaceAddress.ts';
import { json, withBody, type Ctx } from './answering.ts';
import { firstLine, isMalformed } from './bodies.ts';

/** An error class whose instances say the person may not make the change. */
type Forbidding = abstract new (...args: never[]) => Error;

/** The refusals of a person by the rights they have, whatever the change. */
const BY_RIGHTS: readonly Forbidding[] = [OutOfReachError, NoLongerInError];

/** Whether the change was refused because the person may not make it, by their rights or as this class says. */
function isForbidden(error: unknown, forbidding: Forbidding | null): error is Error {
  const kinds = forbidding === null ? BY_RIGHTS : [...BY_RIGHTS, forbidding];
  return kinds.some((kind) => error instanceof kind);
}

/**
 * The change's answer, or the answer to its refusal with the status its kind takes.
 *
 * @throws The error itself when it is no refusal, for the catch-all to report as a 500.
 */
export async function answeredOrRefused(
  c: Ctx,
  forbidding: Forbidding | null,
  change: () => Promise<Response>,
): Promise<Response> {
  try {
    return await change();
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: firstLine(error) });
    if (isForbidden(error, forbidding)) return json(c, 403, { error: error.message });
    if (error instanceof AddressTakenError) return json(c, 409, { error: error.message, field: 'address' });
    if (error instanceof RefusedError) return json(c, 422, { error: error.message });
    throw error;
  }
}

/**
 * What a change by a JSON body takes: the largest body, and the error class that says the person may not make it
 * (null where the rights guard alone decides that).
 */
interface Taking {
  readonly limit: number;
  readonly forbidding: Forbidding | null;
}

/** The change the request's JSON body asks for, answered as {@link answeredOrRefused} does; 400 when there is no body. */
export function bodyAnswered(c: Ctx, taking: Taking, change: (text: string) => Promise<Response>): Promise<Response> {
  return withBody(c, taking.limit, (text) => answeredOrRefused(c, taking.forbidding, () => change(text)));
}
