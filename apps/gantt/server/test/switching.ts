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
import type { HeldSignIn, KeptSignIn, SignInWay, SwitcherRow } from '../src/application/switcher.ts';
import { Sealer } from '../src/infrastructure/sealing.ts';
import { signInLine } from '../src/interface/signInCookies.ts';
import { slotFor } from '../src/interface/signIns.ts';
import type {
  Addressed,
  AskedWorkspace,
  Entered,
  ListedWorkspace,
  Membership,
  SwitcherWorkspaces,
} from '../src/application/workspacePorts.ts';
import type { Newcomer } from '../src/domain/newcomers.ts';
import { AddressTakenError } from '../src/domain/workspaceAddress.ts';
import { makeSignedIn } from './signingIn.ts';
import { makeKey } from './workspaces.ts';

/** Acme as a browser remembers entering it. */
export function makeEntered(over: Partial<Entered> = {}): Entered {
  return { id: 'acme-1', name: 'Acme', ...over };
}

/** Dana's place in Acme: its owner. */
export function makeMembership(over: Partial<Membership> = {}): Membership {
  return { id: 'acme-1', name: 'Acme', address: 'acme', logo: null, role: 'owner', ...over };
}

/** A new workspace as a person asks for it: Studio, empty, at an address made from its name. */
export function makeAskedWorkspace(over: Partial<AskedWorkspace> = {}): AskedWorkspace {
  return { name: 'Studio', address: null, start: 'empty', ...over };
}

/** Dana's Google sign-in, live, that entered Acme. */
export function makeHeldSignIn(over: Partial<HeldSignIn> = {}): HeldSignIn {
  return { person: makeSignedIn(), email: 'dana@acme.example', name: null, entered: [makeEntered()], ...over };
}

/** A name typed on a local copy, marked by the copy of the test services' key (`makeKey`). */
export function makeNameWay(name = 'Dana'): SignInWay {
  return { kind: 'name', name, mark: new Sealer(makeKey()).mark(name) };
}

/** The Cookie header of a browser that entered a local copy by this name, as `POST /api/who` keeps it, or with this way. */
export function makeNameCookie(name = 'Ola', mark = makeNameWay(name)): string {
  const line = signInLine({ slot: slotFor('name', name), at: 0, way: mark, entered: [] });
  return line.slice(0, line.indexOf(';'));
}

/** The cookie a browser keeps for this sign-in, as its name and value. */
export function keptCookie(signIn: KeptSignIn): [string, string] {
  const [pair = ''] = signInLine(signIn).split(';');
  const at = pair.indexOf('=');
  return [pair.slice(0, at), pair.slice(at + 1)];
}

/** The name Dana typed on a local copy, kept by the browser with Acme entered under it. */
export function makeKeptSignIn(over: Partial<KeptSignIn> = {}): KeptSignIn {
  return { slot: 'n-dana', at: 0, way: makeNameWay(), entered: [makeEntered()], ...over };
}

/**
 * The copy's workspaces in memory: who is in which, by email, every workspace made, in order, and the day each person
 * last came into each.
 */
export class MemorySwitcherWorkspaces implements SwitcherWorkspaces {
  /** Each email's memberships, the own first first. */
  readonly memberships = new Map<string, Membership[]>();
  /** The workspaces made: by whom, by email, and as they were asked. */
  readonly made: (readonly [string, AskedWorkspace])[] = [];
  /** The address another person takes: free to whoever asks, taken by the time a workspace is made. */
  raced: string | null = null;
  /** How many people each workspace holds, by its id; one where none is said. */
  readonly sizes = new Map<string, number>();
  /** The day each person last came into each workspace, by its id and their email. */
  readonly visits = new Map<string, string>();
  /** The day it is, which a test may move. */
  today = '2026-12-07';
  /** What keeping a day fails with, when it fails. */
  unkept: Error | null = null;

  /** Over these memberships by email. */
  constructor(memberships: Readonly<Record<string, readonly Membership[]>> = {}) {
    for (const [email, theirs] of Object.entries(memberships)) this.memberships.set(email, [...theirs]);
  }

  /** The person's membership of this workspace, if any. */
  memberIn(id: string, email: string): Promise<Membership | null> {
    return Promise.resolve(this.memberships.get(email)?.find((membership) => membership.id === id) ?? null);
  }

  /** The person's memberships among these as their list shows them: with how many each holds and the day they last came in. */
  async listedFor(ids: readonly string[], email: string): Promise<ListedWorkspace[]> {
    const places = (await Promise.all(ids.map((id) => this.memberIn(id, email)))).filter((place) => place !== null);
    return places.map((place) => {
      const { id } = place;
      return { ...place, members: this.sizes.get(id) ?? 1, lastIn: this.visits.get(`${id} ${email}`) ?? null };
    });
  }

  /** Keep that the person came in today, or fail as told. */
  cameIn(id: string, email: string): Promise<void> {
    if (this.unkept !== null) return Promise.reject(this.unkept);
    this.visits.set(`${id} ${email}`, this.today);
    return Promise.resolve();
  }

  /** Every workspace the person is in. */
  allOf(email: string): Promise<readonly string[]> {
    return Promise.resolve((this.memberships.get(email) ?? []).map((membership) => membership.id));
  }

  /** Every membership of the copy, whoever holds it. */
  #everyones(): Membership[] {
    return [...this.memberships.values()].flat();
  }

  /** Whether nobody belongs to a workspace but this one. */
  isOnly(id: string): Promise<boolean> {
    return Promise.resolve(this.#everyones().every((held) => held.id === id));
  }

  /** Whether nobody's workspace has this address. */
  isFree(address: string): Promise<boolean> {
    return Promise.resolve(this.#everyones().every((held) => held.address !== address));
  }

  /** A new workspace with the next id, its maker its owner, at the address asked for or `made`. */
  make({ email }: Newcomer, asked: AskedWorkspace): Promise<Addressed> {
    if (asked.address !== null && asked.address === this.raced) return Promise.reject(new AddressTakenError());
    this.made.push([email, asked]);
    const made = { id: `made-${String(this.made.length)}`, name: asked.name, address: asked.address ?? 'made' };
    this.memberships.set(email, [...(this.memberships.get(email) ?? []), { ...made, logo: null, role: 'owner' }]);
    return Promise.resolve(made);
  }

  /** None is a first: the copy holds workspaces. */
  makeFirst(): Promise<null> {
    return Promise.resolve(null);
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

/** A browser on the copy's own machine before this app, holding these cookies; a cookie over 4096 bytes it refuses. */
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
      else if (line.length <= 4096) jar.set(name, value);
    }
    const read = await answer.text();
    return [answer.status, read === '' ? null : JSON.parse(read), set.map((line) => line.split('=')[0] ?? '')];
  };
}

/** Acme's row as the switcher gives it to its owner. */
export function makeSwitcherRow(over: Partial<SwitcherRow> = {}): SwitcherRow {
  return {
    ...{ id: 'workspace-1', name: 'Acme', address: 'acme', logo: null, email: null, person: 'Dana' },
    ...{ role: 'owner', members: 1, lastIn: null, current: false, expired: false },
    ...over,
  };
}
