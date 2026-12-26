// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A browser over every address of a copy whose workspaces have host names (#385): a cookie goes to the host that set
 * it, or, with a `Domain`, to that name and every one under it, as RFC 6265 says; the two are two cookies even under
 * one name.
 */
import { z } from 'zod';
import type { Around } from './switcherApp.ts';
import { switcherApp } from './switcherApp.ts';
import type { Services } from '../src/interface/services.ts';

/** The copy's own address in these tests. */
export const HOME = 'https://vikha.local';

/** Acme's address, where Ola and Omar are in. */
export const ACME = 'https://acme.vikha.local';

/** Quillbrook's address, where Ola and Omar are in. */
export const QUILLBROOK = 'https://quillbrook.vikha.local';

/** The address of Lumen Works, where nobody is in. */
export const LUMEN = 'https://lumen.vikha.local';

/** A cookie kept: its name, its value, the host it goes to and whether to every name under it. */
interface Kept {
  readonly name: string;
  readonly value: string;
  readonly host: string;
  readonly isWide: boolean;
}

/**
 * What is asked: the address, and a JSON body, the method, the page it comes from or what is accepted when not a plain
 * read.
 */
interface AskedAt {
  readonly method?: string;
  readonly body?: unknown;
  readonly origin?: string;
  readonly accept?: string;
}

/** An answer: its status, its JSON (its text when it is none), where it sends the browser. */
export interface AnswerAt {
  readonly status: number;
  readonly body: unknown;
  readonly to: string | null;
}

/** A text an answer may leave out, and a list of them. */
const [TEXT, TEXTS] = [z.string().optional(), z.array(z.string()).optional()];

/** The parts of an answer's body these tests read. */
const SAID = z.object({
  person: z.object({ name: z.string() }).nullish(),
  ways: TEXTS,
  names: TEXTS,
  url: TEXT,
  link: TEXT,
  home: TEXT,
  lead: TEXT,
  reason: TEXT,
  workspace: z.union([z.object({ name: z.string() }), z.string()]).optional(),
  workspaces: z
    .array(
      z.object({
        name: z.string(),
        current: z.boolean().optional(),
        url: TEXT,
        lastIn: z.string().nullish(),
      }),
    )
    .default([]),
  invitations: z.array(z.object({ workspace: z.object({ name: z.string() }) })).default([]),
});

/** What the answer's body says. */
export function said({ body }: Pick<AnswerAt, 'body'>): z.infer<typeof SAID> {
  return SAID.parse(body);
}

/** The text read as JSON; as it is when it is none. */
function readAs(text: string): unknown {
  return text.startsWith('{') ? JSON.parse(text) : text;
}

/** A browser that keeps cookies by host, on this app. */
export class HostBrowser {
  readonly #app: { fetch(request: Request): Response | Promise<Response> };
  #jar: Kept[] = [];
  /** Every Set-Cookie line it was sent, in order. */
  readonly set: string[] = [];

  /** On this app, with no cookies. */
  constructor(app: { fetch(request: Request): Response | Promise<Response> }) {
    this.#app = app;
  }

  /** Keep the cookies these lines set at this host. */
  keep(host: string, lines: readonly string[]): void {
    for (const line of lines) {
      const pair = line.slice(0, line.indexOf(';'));
      const domain = /; Domain=([^;]+)/u.exec(line)?.[1];
      const [name, value] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)];
      const kept = { name, value, host: domain ?? host, isWide: domain !== undefined };
      this.#jar = this.#jar.filter((one) => one.name !== name || one.host !== kept.host || one.isWide !== kept.isWide);
      if (!line.includes('Max-Age=0')) this.#jar.push(kept);
    }
  }

  /** The names of the cookies it sends to this host, in order. */
  names(host: string): string[] {
    return this.#sentTo(host).map((one) => one.name);
  }

  /** Ask for this address, sending its cookies and keeping what is set. */
  async ask(url: string, { method = 'GET', body, origin, accept = '*/*' }: AskedAt = {}): Promise<AnswerAt> {
    const { host, hostname } = new URL(url);
    const text = body === undefined ? null : JSON.stringify(body);
    const cookies = this.#sentTo(hostname).map(({ name, value }) => `${name}=${value}`);
    const headers = {
      ...{ Host: host, Cookie: cookies.join('; '), 'Content-Type': 'application/json', Accept: accept },
      ...{ 'Content-Length': String(text?.length ?? 0), ...(origin === undefined ? {} : { Origin: origin }) },
    };
    const answer = await this.#app.fetch(new Request(url, { method, body: text, headers }));
    const lines = answer.headers.getSetCookie();
    this.set.push(...lines);
    this.keep(hostname, lines);
    return { status: answer.status, body: readAs(await answer.text()), to: answer.headers.get('location') };
  }

  /** The cookies that go to this host. */
  #sentTo(host: string): Kept[] {
    return this.#jar.filter((one) => one.host === host || (one.isWide && host.endsWith(`.${one.host}`)));
  }
}

/** A browser on the switcher's app, each workspace at its address under `vikha.local`. */
export async function hostBrowser(over: Partial<Services> = {}, around: Around = {}): Promise<HostBrowser> {
  const { app } = await switcherApp(over, { hosts: ['vikha.local', '*.vikha.local'], ...around });
  return new HostBrowser(app);
}

/** Enter by this name at the address. */
export async function enterAt(browser: HostBrowser, origin: string, name = 'Ola'): Promise<number> {
  return (await browser.ask(`${origin}/api/who`, { method: 'POST', body: { name } })).status;
}

/** Pick the workspace with this id at the address, as the switcher and the list of workspaces do. */
export async function pickAt(browser: HostBrowser, origin: string, workspace: string): Promise<number> {
  return (await browser.ask(`${origin}/api/session`, { method: 'PUT', body: { workspace } })).status;
}

/** The name of the workspace the switcher says is open at the address; null when none is. */
export async function openAt(browser: HostBrowser, origin: string): Promise<unknown> {
  const rows = said(await browser.ask(`${origin}/api/workspaces`)).workspaces;
  return rows.find((row) => row.current)?.name ?? null;
}
