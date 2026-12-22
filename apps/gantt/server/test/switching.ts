// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switcher's test data (#245): a workspace entered, a person's membership, a browser's sign-in as the switcher
 * meets it and as the browser keeps it, the copy's workspaces in memory as the switcher meets them, and a browser that
 * keeps its cookies between requests to an app.
 *
 * @remarks
 * Dana is the owner of Acme (`acme-1`) by default; a test adds the workspaces and roles it asserts on. Pinned by
 * `test/smoke/switchingFactories.test.ts`.
 */
import type { HeldSignIn, KeptSignIn, SignInWay } from '../src/application/switcher.ts';
import { Sealer } from '../src/infrastructure/sealing.ts';
import { signInLine, slotFor } from '../src/interface/signIns.ts';
import type { Entered, Membership, SwitcherWorkspaces } from '../src/application/workspacePorts.ts';
import { makeSignedIn } from './signingIn.ts';
import { makeKey } from './workspaces.ts';

/** Acme as a browser remembers entering it. */
export function makeEntered(over: Partial<Entered> = {}): Entered {
  return { id: 'acme-1', name: 'Acme', ...over };
}

/** Dana's place in Acme: its owner. */
export function makeMembership(over: Partial<Membership> = {}): Membership {
  return { id: 'acme-1', name: 'Acme', role: 'owner', ...over };
}

/** Dana's Google sign-in, live, that entered Acme. */
export function makeHeldSignIn(over: Partial<HeldSignIn> = {}): HeldSignIn {
  return { person: makeSignedIn(), email: 'dana@acme.example', entered: [makeEntered()], ...over };
}

/** A name typed on a local copy, marked by the copy of the test services' key (`makeKey`). */
export function makeNameWay(name = 'Dana'): SignInWay {
  return { kind: 'name', name, mark: new Sealer(makeKey()).mark(name) };
}

/** The Cookie header of a browser that entered a local copy by this name, as `POST /api/who` keeps it, or with this way. */
export function makeNameCookie(name = 'Ola', mark = makeNameWay(name)): string {
  const line = signInLine({ slot: slotFor('name', name), way: mark, entered: [] });
  return line.slice(0, line.indexOf(';'));
}

/** The name Dana typed on a local copy, kept by the browser with Acme entered under it. */
export function makeKeptSignIn(over: Partial<KeptSignIn> = {}): KeptSignIn {
  return { slot: 'n-dana', way: makeNameWay(), entered: [makeEntered()], ...over };
}

/** The copy's workspaces in memory: who is in which, by email, and every workspace made, in order. */
export class MemorySwitcherWorkspaces implements SwitcherWorkspaces {
  /** Each email's memberships, the own first first. */
  readonly memberships = new Map<string, Membership[]>();
  /** The workspaces made: by whom and with what name. */
  readonly made: (readonly [string, string])[] = [];

  /** Over these memberships by email. */
  constructor(memberships: Readonly<Record<string, readonly Membership[]>> = {}) {
    for (const [email, theirs] of Object.entries(memberships)) this.memberships.set(email, [...theirs]);
  }

  /** The person's membership of this workspace, if any. */
  memberIn(id: string, email: string): Promise<Membership | null> {
    return Promise.resolve(this.memberships.get(email)?.find((membership) => membership.id === id) ?? null);
  }

  /** Every workspace the person is in. */
  allOf(email: string): Promise<readonly string[]> {
    return Promise.resolve((this.memberships.get(email) ?? []).map((membership) => membership.id));
  }

  /** A new workspace with the next id, its maker its owner. */
  make(owner: string, name: string): Promise<Entered> {
    this.made.push([owner, name]);
    const made = { id: `made-${String(this.made.length)}`, name };
    this.memberships.set(owner, [...(this.memberships.get(owner) ?? []), { ...made, role: 'owner' }]);
    return Promise.resolve(made);
  }
}

/** What a browser sends: the method, the path, a JSON body. */
export interface Sent {
  readonly method?: string;
  readonly path: string;
  readonly body?: unknown;
}

/** An answer as read: its status, its JSON (null without a body), the names of the cookies it set or dropped. */
export type Answer = readonly [number, unknown, readonly string[]];

/** A browser: it sends a request with every cookie it keeps (no Cookie header when none), and keeps what is set. */
export type Browser = (sent: Sent) => Promise<Answer>;

/** A browser on the copy's own machine before this app, holding these cookies. */
export function browsing(
  app: { fetch(request: Request): Response | Promise<Response> },
  kept: Readonly<Record<string, string>> = {},
): Browser {
  const jar = new Map(Object.entries(kept));
  return async ({ method = 'GET', path, body }) => {
    const text = body === undefined ? null : JSON.stringify(body);
    const headers = new Headers({ Host: '127.0.0.1', 'Content-Type': 'application/json' });
    headers.set('Content-Length', String(text?.length ?? 0));
    if (jar.size > 0) headers.set('Cookie', [...jar].map(([name, value]) => `${name}=${value}`).join('; '));
    const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { method, body: text, headers }));
    const set = answer.headers.getSetCookie();
    for (const line of set) {
      const [name = '', value = ''] = (line.split(';')[0] ?? '').split('=');
      if (line.includes('Max-Age=0')) jar.delete(name);
      else jar.set(name, value);
    }
    const read = await answer.text();
    return [answer.status, read === '' ? null : JSON.parse(read), set.map((line) => line.split('=')[0] ?? '')];
  };
}
