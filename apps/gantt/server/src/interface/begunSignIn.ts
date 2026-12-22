// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cookie a begun sign-in waits in: its verifier, state and nonce, sent back only to `/auth`, for ten minutes.
 *
 * @security the begun sign-in's proof - it stays in the browser that began it, closed to the page's scripts
 */
import { z } from 'zod';
import type { SignInProof } from '../application/signInPorts.ts';
import type { Ctx } from './answering.ts';
import { cookie, cookieOf, jsonIn } from './cookies.ts';

/** The cookie's name. */
const NAME = 'vikha_verifier';

/** How long a begun sign-in waits for its answer, in seconds. */
const WAITS = 10 * 60;

/** One part of the proof as the cookie holds it. */
const PART = z.string().min(1).max(2048);

/** The cookie's value, once read. */
const PROOF = z.object({ verifier: PART, state: PART, nonce: PART }).strict();

/** The Set-Cookie line that keeps the proof until the answer comes back. */
export function begunLine({ verifier, state, nonce }: SignInProof): string {
  const value = Buffer.from(JSON.stringify({ verifier, state, nonce })).toString('base64url');
  return cookie(NAME, value, { path: '/auth', seconds: WAITS });
}

/** The Set-Cookie line that drops the begun sign-in. */
export const NO_BEGUN = cookie(NAME, '', { path: '/auth', seconds: 0 });

/** The proof of the sign-in the browser began; null when it keeps none, or something else under its name. */
export function begunProof(c: Ctx): SignInProof | null {
  const kept = cookieOf(c, NAME);
  const read = kept === undefined ? null : jsonIn(kept);
  const parsed = read?.ok === true ? PROOF.safeParse(read.value) : null;
  return parsed?.success === true ? parsed.data : null;
}
