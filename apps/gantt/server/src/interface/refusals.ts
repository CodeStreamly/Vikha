// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A change's refusals as answers: a malformed body 400, a person not allowed 403, a refused change 422. */
import { RefusedError } from '../domain/recording.ts';
import { json, type Ctx } from './answering.ts';
import { firstLine, isMalformed } from './bodies.ts';

/** An error class whose instances say the person may not make the change. */
type Forbidding = abstract new (...args: never[]) => Error;

/**
 * The change's answer, or the answer to its refusal with the status its kind takes.
 *
 * @throws The error itself when it is no refusal, for the catch-all to report as a 500.
 */
export async function answeredOrRefused(
  c: Ctx,
  forbidding: Forbidding,
  change: () => Promise<Response>,
): Promise<Response> {
  try {
    return await change();
  } catch (error: unknown) {
    if (isMalformed(error)) return json(c, 400, { error: firstLine(error) });
    if (error instanceof forbidding) return json(c, 403, { error: error.message });
    if (error instanceof RefusedError) return json(c, 422, { error: error.message });
    throw error;
  }
}
