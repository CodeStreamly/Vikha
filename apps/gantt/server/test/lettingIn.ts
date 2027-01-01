// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Acme Agent and a browser on a copy of Acme and Quillbrook at addresses of their own: let into both at the consent
 * window, its code exchanged, moved in Settings → Connections and calling with its token.
 *
 * @remarks
 * Ola owns Acme and is a member of Quillbrook, entered by name, unless a test puts people elsewhere. The client is
 * `client-1`. Its first consent gives the code `secret-1`, the connection `client-2` (its grant in Acme too, and
 * `client-2-quill-1` in Quillbrook) and the tokens `secret-2` and `secret-3`; its second the code `secret-4`, the
 * connection `client-3` and the tokens `secret-5` and `secret-6`.
 */
import { z } from 'zod';
import { Connections } from '../src/application/connections.ts';
import type { KeptSignIn } from '../src/application/switcher.ts';
import type { Membership } from '../src/application/workspacePorts.ts';
import type { GrantPerson } from '../src/domain/access.ts';
import { nameEmail } from '../src/domain/enteredNames.ts';
import type { Services } from '../src/interface/services.ts';
import { signInLine } from '../src/interface/signInCookies.ts';
import { slotFor } from '../src/interface/signIns.ts';
import { makeAccess } from './access.ts';
import { CALLED, type Fetch } from './agent.ts';
import { askedAt, authorizeQuery, exchangeFields, readCall } from './authorizing.ts';
import { CALLBACK, makeEmail, makeGrantPerson } from './factories.ts';
import { ACME, enterAt, HOME, HostBrowser, QUILLBROOK, type AnswerAt } from './hostBrowser.ts';
import type { MemoryAccess } from './memoryAccess.ts';
import { switcherApp } from './switcherApp.ts';
import { makeKeptSignIn, makeMembership, makeNameWay, type MemorySwitcherWorkspaces } from './switching.ts';

/** A workspace chosen for the client, with its rights there. */
interface Chosen {
  readonly id: string;
  readonly rights: 'read' | 'propose';
}

/** Acme and Quillbrook as chosen in these tests: to propose in the first, to read in the second. */
export const [IN_ACME, IN_QUILLBROOK]: readonly [Chosen, Chosen] = [
  { id: 'workspace-1', rights: 'propose' },
  { id: 'quill-1', rights: 'read' },
];

/** Ola's place in Quillbrook: a member. */
export function makeQuillbrook(over: Partial<Membership> = {}): Membership {
  return makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member', ...over });
}

/** Acme's row as the page is told it where its address is not known: its owner Ola's by name, the client not in it. */
export function makeUnaddressedRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const who = { person: 'Ola', email: null, role: 'owner' };
  return { id: 'workspace-1', name: 'Acme', logo: null, ...who, expired: false, rights: null, ...over };
}

/** A workspace's row on a copy that gives each its address: Acme's. */
export function makePlaceRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return makeUnaddressedRow({ url: ACME, ...over });
}

/** Quillbrook's row: a member's. */
export function makeQuillbrookRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return makePlaceRow({ id: 'quill-1', name: 'Quillbrook', role: 'member', url: QUILLBROOK, ...over });
}

/** A browser, the memory the clients are kept in, who belongs where, and calls of the copy. */
export interface LettingIn {
  readonly browser: HostBrowser;
  readonly store: MemoryAccess;
  readonly workspaces: MemorySwitcherWorkspaces;
  /** The copy as the client calls it. */
  readonly fetch: Fetch;
  /** The window's answer to the client's request. */
  readonly window: (origin?: string) => Promise<AnswerAt>;
  /** Allow the client in these workspaces. */
  readonly allow: (chosen: readonly Chosen[], origin?: string) => Promise<AnswerAt>;
  /** Exchange the code. */
  readonly exchange: (code?: string, origin?: string) => Promise<number>;
  /** The addresses of the workspaces the client finds with this token at this address; the answer's status when refused. */
  readonly foundWith: (token?: string, origin?: string) => Promise<readonly string[] | number>;
}

/** What `read_workspaces` tells: each workspace the client works in. */
const FOUND = z.object({ workspaces: z.array(z.object({ address: z.string() })) });

/** The app the browser and the client call. */
type App = Awaited<ReturnType<typeof switcherApp>>['app'];

/** The addresses the client finds with the token at this address, or the status it is refused with. */
async function found(app: App, token: string, origin: string): Promise<readonly string[] | number> {
  const params = { name: 'read_workspaces', arguments: {} };
  const answer = await askedAt(app, { origin, token }, { method: 'tools/call', params });
  if (answer.status !== 200) return answer.status;
  const [, called] = await readCall(answer);
  const text = z.object({ result: CALLED }).parse(called).result.content[0]?.text ?? '';
  return FOUND.parse(JSON.parse(text)).workspaces.map(({ address }) => address);
}

/** Exchange a code for tokens: the answer's status. */
async function exchanged(app: App, code: string, origin: string): Promise<number> {
  const body = new URLSearchParams(exchangeFields({ code, resource: `${origin}/mcp` })).toString();
  const headers = { Host: new URL(origin).host, 'Content-Type': 'application/x-www-form-urlencoded' };
  return (await app.fetch(new Request(`${origin}/mcp/token`, { method: 'POST', body, headers }))).status;
}

/**
 * The copy with the Acme Agent registered and a browser entered as Ola, and in Quillbrook as Omar when he is among these
 * people, who belong where they say; these services of Acme swapped in.
 */
export async function lettingIn(
  people: Readonly<Record<string, readonly Membership[]>> = {},
  swapped: Partial<Services> = {},
): Promise<LettingIn> {
  const { store, access, tokens, moment } = makeAccess();
  const whole: MemoryAccess = store;
  const clientsOf = (id: string): Connections => new Connections({ store: whole.in(id), whole, moment });
  const [connections, quillbrook] = [clientsOf('workspace-1'), { connections: clientsOf('quill-1') }];
  const others = Object.fromEntries(Object.entries(people).map(([name, theirs]) => [nameEmail(name), theirs]));
  const around = { hosts: ['vikha.local', '*.vikha.local'], quillbrook, others };
  const { app, workspaces } = await switcherApp({ access, tokens, connections, ...swapped }, around);
  const browser = new HostBrowser(app);
  await enterAt(browser, HOME);
  if (people['Omar'] !== undefined) {
    const entered = [{ id: 'quill-1', name: 'Quillbrook' }];
    const omar = makeKeptSignIn({ slot: slotFor('name', 'Omar'), way: makeNameWay('Omar'), entered });
    keepEverywhere(browser, omar);
  }
  const client = { client_name: 'Acme Agent', redirect_uris: [CALLBACK] };
  await browser.ask(`${HOME}/mcp/register`, { method: 'POST', body: client });
  const request = (origin: string): string => authorizeQuery({ resource: `${origin}/mcp` });
  return {
    ...{ browser, store, workspaces, fetch: async (asked) => app.fetch(asked) },
    window: (origin = HOME) => browser.ask(`${origin}/mcp/consent?${request(origin)}`),
    allow: (chosen, origin = HOME) => {
      const body = { request: request(origin), answer: 'allow', workspaces: chosen };
      return browser.ask(`${origin}/mcp/consent`, { method: 'POST', body });
    },
    exchange: (code = 'secret-1', origin = HOME) => exchanged(app, code, origin),
    foundWith: (token = 'secret-2', origin = HOME) => found(app, token, origin),
  };
}

/** Keep this sign-in in the browser for every address of the copy. */
function keepEverywhere(browser: HostBrowser, signIn: KeptSignIn): void {
  browser.keep('vikha.local', [`${signInLine(signIn).replace('vikha_in_', 'vikha_on_')}; Domain=vikha.local`]);
}

/** The copy with the client let into Acme, to propose, and into Quillbrook, to read. */
export async function letIntoBoth(people: Readonly<Record<string, readonly Membership[]>> = {}): Promise<LettingIn> {
  const made = await lettingIn(people);
  await made.allow([IN_ACME, IN_QUILLBROOK]);
  await made.exchange();
  return made;
}

/** The client let into both, Quillbrook's sign-in in this browser an account's that ran out since. */
export async function quillbrookRanOut(rights: 'read' | 'propose'): Promise<LettingIn> {
  const made = await letIntoBoth({ Ola: [makeMembership({ id: 'workspace-1' }), makeQuillbrook()] });
  made.workspaces.memberships.forEach((theirs) => theirs.splice(1));
  givenIn(made.store, 'quill-1', makeGrantPerson());
  await made.store.setRights('client-2-quill-1', rights);
  ranOut(made.browser, { id: 'quill-1', name: 'Quillbrook' });
  return made;
}

/** Ask Settings → Connections at Acme's address, or at this one, for this. */
export function toConnections(
  browser: HostBrowser,
  asked: { readonly path?: string; readonly method?: string; readonly body?: unknown; readonly origin?: string } = {},
): Promise<AnswerAt> {
  const { path = '', method = 'GET', body, origin = ACME } = asked;
  return browser.ask(`${origin}/api/connections${path}`, { method, ...(body === undefined ? {} : { body }) });
}

/** What each client's row says of its other workspaces, in the list the answer holds. */
export function reachIn({ body }: AnswerAt): unknown {
  const LIST = z.object({
    clients: z.array(z.object({ places: z.unknown().optional(), elsewhere: z.unknown().optional() })),
  });
  return LIST.parse(body).clients.map(({ places, elsewhere }) => ({ places, elsewhere }));
}

/** Keep a sign-in in the browser that ran out, with which this workspace was entered: an account of nobody's session. */
export function ranOut(browser: HostBrowser, entered: { readonly id: string; readonly name: string }): void {
  const session = { access: 'gone-1', refresh: 'gone-2' };
  const way = { kind: 'account', session, email: 'dana@acme.example' } as const;
  keepEverywhere(browser, makeKeptSignIn({ slot: slotFor('account', 'gone'), way, entered: [entered] }));
}

/** Omar, who lets clients in from a browser of his own. */
export const makeOmar = (): GrantPerson => makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' });

/** Give every grant of the client in this workspace to this person, who let it in there from another browser. */
export function givenIn(store: MemoryAccess, id: string, person: GrantPerson): void {
  for (const grant of store.grants.values()) if (grant.workspace === id) Object.assign(grant, { person });
}

/** End every grant of the client in this workspace. */
export function endIn(store: MemoryAccess, id: string): void {
  for (const grant of store.grants.values()) if (grant.workspace === id) Object.assign(grant, { isRevoked: true });
}

/** The live grants of the client: the workspace of each, its rights there and who let it in. */
export function standing(store: MemoryAccess): string[] {
  return [...store.grants.values()]
    .filter(({ isRevoked }) => !isRevoked)
    .map(({ workspace, rights, person }) => `${workspace} ${rights} ${person?.name ?? 'nobody'}`);
}

/** The rows the answer holds under this name. */
export function rowsIn({ body }: AnswerAt, name: 'places' | 'workspaces'): unknown {
  return z.record(z.string(), z.unknown()).parse(body)[name];
}
