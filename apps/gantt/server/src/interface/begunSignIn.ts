// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The cookie a begun sign-in waits in: its verifier, state and nonce, the page it started from unless that is the
 * start, and for the trial of a client which one it is (#237), sent back only to `/auth`, for ten minutes.
 *
 * @security the begun sign-in's proof - it stays in the browser that began it, closed to the page's scripts; the page
 * is checked again as it is read, so a cookie someone else wrote leads to no other site
 */
import { z } from 'zod';
import type { SignInProof } from '../application/signInPorts.ts';
import { WAITS } from '../application/signInReturns.ts';
import { returnPage, START } from '../domain/returnPage.ts';
import { siteOrigin, type Ctx } from './answering.ts';
import { cookie, cookieOf, jsonIn } from './cookies.ts';

/** The cookie's name. */
const NAME = 'vikha_verifier';

/** One part of the proof as the cookie holds it. */
const PART = z.string().min(1).max(2048);

/** Which trial the cookie is of, once read. */
const TRIAL = z.object({ attempt: PART, by: PART, workspace: PART }).strict();

/** The cookie's value, once read. */
const BEGUN = z
  .object({ verifier: PART, state: PART, nonce: PART, page: z.string().default(START), trial: TRIAL.optional() })
  .strict();

/** The trial of a client: the save it is of, the address of who began it, and the workspace they began it from. */
export type BegunTrial = z.infer<typeof TRIAL>;

/** A sign-in begun in the browser: what proves its answer, the page of the copy it ends on, the trial it is, if one. */
interface BegunSignIn {
  readonly proof: SignInProof;
  readonly page: string;
  readonly trial?: BegunTrial | undefined;
}

/** A trial begun in the browser. */
export interface TrialBegun extends BegunSignIn {
  readonly trial: BegunTrial;
}

/** Whether what the browser began is the trial of a client. */
export function isTrial(begun: BegunSignIn): begun is TrialBegun {
  return begun.trial !== undefined;
}

/** The Set-Cookie line that keeps the begun sign-in until the answer comes back. */
export function begunLine({ proof, page, trial }: BegunSignIn): string {
  const { verifier, state, nonce } = proof;
  const kept = { verifier, state, nonce, ...(page === START ? {} : { page }), trial };
  const value = Buffer.from(JSON.stringify(kept)).toString('base64url');
  return cookie(NAME, value, { path: '/auth', seconds: WAITS });
}

/** The Set-Cookie line that drops the begun sign-in. */
export const NO_BEGUN = cookie(NAME, '', { path: '/auth', seconds: 0 });

/** The sign-in the browser began; null when it keeps none, or something else under its name. */
export function begunSignIn(c: Ctx): BegunSignIn | null {
  const kept = cookieOf(c, NAME);
  const read = kept === undefined ? null : jsonIn(kept);
  const parsed = read?.ok === true ? BEGUN.safeParse(read.value) : null;
  if (parsed?.success !== true) return null;
  const { page, trial, ...proof } = parsed.data;
  return { proof, page: returnPage(page, siteOrigin(c)), trial };
}

/**
 * The sign-in this browser began that the answer at this address is to; null when it keeps none, or a later one.
 *
 * @remarks
 * It keeps one, the last: a sign-in begun in another tab since takes the place of the one before. An answer that names
 * no state is taken for one to it, and proves it by its verifier.
 */
export function begunOf(c: Ctx): BegunSignIn | null {
  const [begun, state] = [begunSignIn(c), c.req.query('state')];
  return state === undefined || state === begun?.proof.state ? begun : null;
}
