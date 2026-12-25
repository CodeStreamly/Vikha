// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Ola's trials of the copy's own Google client over HTTP: her copy with `client-2` on trial, a trial begun, answered and
 * ended in a browser on it, and how the sign-in stands after it.
 *
 * @remarks
 * Called without a socket, each browser keeping its cookies (`hostBrowser.ts`). The copy is on its own machine, opened
 * at `https://vikha.local`; Ola entered it by her name and owns Acme. The provider is in memory: it sends Ola's own
 * account back unless a test says who comes.
 */
import type { ClientInUse } from '../src/application/signInTrialPorts.ts';
import { openChangingCopy } from './changingSignIn.ts';
import { makeEmail } from './factories.ts';
import { enterAt, HOME, HostBrowser, type AnswerAt } from './hostBrowser.ts';
import { AT, makePassing } from './signInClients.ts';

/** The page of Settings a trial is begun from and ends on. */
export const PAGE = '/#/settings?tab=sign-in';

/** Ola's own Google account, of no company. */
export const OLAS = makePassing({ name: 'Ola Berg', email: makeEmail('ola', 'gmail.com'), domain: null });

/** The client saved: `client-2`, for anyone's account. */
export const SAVE = { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' };

/** A copy on its own machine and Ola's browser on it. */
export type Olas = Awaited<ReturnType<typeof openChangingCopy>> & { readonly browser: HostBrowser };

/** The copy using this client (none by default), entered by Ola by her name, `client-2` on trial, her account to come. */
export async function openOlas(client: ClientInUse | null = null): Promise<Olas> {
  const copy = await openChangingCopy(client);
  const browser = new HostBrowser(copy.app);
  await enterAt(browser, HOME);
  await browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: SAVE });
  copy.provider.back = { account: OLAS, unvouched: null };
  copy.signs.claims = { sub: 'sub-ola', name: OLAS.name, email: OLAS.email, hd: undefined };
  return { ...copy, browser };
}

/** The address a trial is begun at from this page, which shows this client, set when every one is. */
export function trialOf(client = 'client-2', page = PAGE): string {
  return `/auth/trial?${new URLSearchParams({ page, client, set: AT }).toString()}`;
}

/** The trial begun in this browser from Settings: the answer, and its query at the provider. */
export async function begun(
  browser: HostBrowser,
  trial = trialOf(),
): Promise<{ answer: AnswerAt; query: URLSearchParams }> {
  const answer = await browser.ask(`${HOME}${trial}`);
  return { answer, query: new URL(answer.to ?? HOME, HOME).searchParams };
}

/** What the cookie set last keeps, as text. */
export function keptIn(browser: HostBrowser): string {
  const line = browser.set.at(-1) ?? '';
  return Buffer.from(line.slice(line.indexOf('=') + 1, line.indexOf(';')), 'base64url').toString();
}

/** The address the provider sends the browser to with this answer: the one the trial began at. */
export function backWith(query: URLSearchParams, came: Readonly<Record<string, string>> = { code: 'code-1' }): string {
  const answered = new URLSearchParams({ ...came, state: query.get('state') ?? '' });
  return `${HOME}/auth/back?${answered.toString()}`;
}

/** The trial begun and answered in this browser: where it ends. */
export async function tried(browser: HostBrowser, came?: Readonly<Record<string, string>>): Promise<AnswerAt> {
  const { query } = await begun(browser);
  return browser.ask(backWith(query, came));
}

/** These fields of how the sign-in stands, as this browser reads it. */
export async function standing(browser: HostBrowser, ...names: readonly string[]): Promise<unknown[]> {
  const { body } = await browser.ask(`${HOME}/api/copy/sign-in`);
  const read = new Map<string, unknown>(Object.entries(body ?? {}));
  return names.map((name) => read.get(name));
}
