// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for connecting AI clients, invented: a connected client, and fakes of the connections and the
 * consent window's server.
 */
import type { ConsentAnswer, ConsentAsk, ConsentServer } from '../src/application/consent.ts';
import type { ClientSpace } from '../../design-system/index.d.ts';
import type { AwayChoice, AwayStore, ChosenPlace } from '../src/application/awayChoice.ts';
import type { ClientMove, ConnectedClients, ConnectionsStore } from '../src/application/connections.ts';
import type { ClientRights, Connection } from '../src/application/ports.ts';
import type { SigningAway } from '../src/presentation/signInAway.ts';

/** The Acme Agent, connected at 09:00 on 3 Dec 2026, read only, never used, allowed by nobody; `over` changes some of it. */
export function makeConnection(over: Partial<Connection> = {}): Connection {
  return {
    id: 'grant-1',
    name: 'Acme Agent',
    connectedAt: '2026-12-03T09:00:00.000Z',
    lastUsedAt: null,
    rights: 'read',
    allowedBy: null,
    ...over,
  };
}

/** Workspaces chosen, as a call to the server is written down. */
export function placesSaid(chosen: readonly ChosenPlace[]): string {
  return `[${chosen.map(({ id, rights }) => `${id} ${rights}`).join(', ')}]`;
}

/** The workspace with the rights a move leaves the client there. */
function movedTo(place: ClientSpace, chosen: readonly ChosenPlace[]): ClientSpace {
  return { ...place, rights: chosen.find(({ id }) => id === place.id)?.rights ?? null };
}

/**
 * The client after a move, as the server lists it where Acme is open: by its grant there, else by the one in the first
 * workspace it is left in; in none that this browser knows it is listed no more, though it works elsewhere.
 */
function movedClient(client: Connection, chosen: readonly ChosenPlace[]): Connection[] {
  const [first] = chosen;
  if (first === undefined) return [];
  const here = chosen.find(({ id }) => id === 'acme-1');
  const [id, { rights }] = here === undefined ? [`${client.id}-${first.id}`, first] : [client.id, here];
  return [{ ...client, id, rights, places: (client.places ?? []).map((place) => movedTo(place, chosen)) }];
}

/**
 * A fake ConnectionsStore over these clients, asked at the copy's own address: it changes and revokes them as the server would, each call recorded.
 *
 * @remarks
 * With a `failure`, the calls it names reject with it: every call, or only the changes (the list still answers).
 */
export function fakeConnections(
  clients: readonly Connection[],
  failure: Error | null = null,
  failing: 'every call' | 'changes' = 'every call',
): ConnectionsStore & { calls: string[] } {
  const calls: string[] = [];
  let kept = [...clients];
  const answer = (call: string, next: () => Connection[]): Promise<ConnectedClients> => {
    calls.push(call);
    if (failure !== null && (failing === 'every call' || call !== 'list')) return Promise.reject(failure);
    kept = next();
    return Promise.resolve({ clients: [...kept], home: null });
  };
  return {
    calls,
    list: () => answer('list', () => kept),
    change: (id: string, rights: ClientRights) =>
      answer(`change ${id} ${rights}`, () => kept.map((c) => (c.id === id ? { ...c, rights } : c))),
    move: (id: string, { workspaces, was }: ClientMove) =>
      answer(`move ${id} ${placesSaid(was)} -> ${placesSaid(workspaces)}`, () =>
        kept.flatMap((c) => (c.id === id ? movedClient(c, workspaces) : [c])),
      ),
    end: (id: string) => answer(`end ${id}`, () => kept.filter((c) => c.id !== id)),
    revoke: (id: string) => answer(`revoke ${id}`, () => kept.filter((c) => c.id !== id)),
  };
}

/** A workspace the person may allow a client in: Acme, entered by Dana, its owner, the client not in it; `over` changes some of it. */
export function makePlace(over: Partial<ConsentAsk['workspaces'][0]> = {}): ConsentAsk['workspaces'][0] {
  const entered = { email: 'dana@acme.example', person: 'Dana', role: 'owner', expired: false };
  return { id: 'acme-1', name: 'Acme', logo: null, ...entered, rights: null, ...over };
}

/** The workspaces the person may allow a client in: Acme and Lumen Works. */
export function makeWorkspaces(): ConsentAsk['workspaces'] {
  return [makePlace(), makePlace({ id: 'lumen-1', name: 'Lumen Works' })];
}

/**
 * The choice of Acme, to read, left in Settings → Connections of Acme's own chart to sign in to Lumen Works; `over`
 * changes some of it.
 */
export function makeAway(over: Partial<AwayChoice> = {}): AwayChoice {
  const at = { page: '/#/gantt?settings=connections', workspace: 'acme-1', asked: 'lumen-1', client: 'grant-1' };
  return { ...at, live: ['acme-1'], chosen: [{ id: 'acme-1', rights: 'read' }], came: null, ...over };
}

/** The client moved from Acme, to read, to Acme and Lumen Works, where it is to record. */
export function makeMove(): ClientMove {
  const read = { id: 'acme-1', rights: 'read' as const };
  return { was: [read], workspaces: [read, { id: 'lumen-1', rights: 'propose' }] };
}

/** Signing in by Google from Acme's chart, each choice left behind written to `left`; `over` changes some of it. */
export function makeSigning(over: Partial<SigningAway> = {}, left: [string, AwayChoice][] = []): SigningAway {
  return {
    way: () => 'google',
    here: () => ({ page: '/#/gantt?settings=connections', workspace: 'acme-1' }),
    leave: (way, choice) => left.push([way, choice]),
    left: null,
    ...over,
  };
}

/** A tab this choice waits in, none unless given; `kept` holds the one waiting now. */
export function fakeAway(waiting: AwayChoice | null = null): AwayStore & { readonly kept: () => AwayChoice | null } {
  let kept = waiting;
  return {
    kept: () => kept,
    keep: (choice) => {
      kept = choice;
    },
    take: () => {
      const taken = kept;
      kept = null;
      return taken;
    },
  };
}

/** What the consent window's server is asked about the Acme Agent by a person of two workspaces, Lumen Works open; `over` changes some of it. */
export function makeConsentAsk(over: Partial<ConsentAsk> = {}): ConsentAsk {
  return {
    client: 'Acme Agent',
    host: 'agent.acme.example',
    person: { name: 'Dana', email: 'dana@acme.example' },
    workspaces: makeWorkspaces(),
    workspace: 'lumen-1',
    ...over,
  };
}

/** A fake ConsentServer: `ask` answers `asked`, an answer goes back to the Acme Agent's callback; either may fail. */
export function fakeConsent(
  asked: ConsentAsk | Error,
  answered: string | Error = 'https://agent.acme.example/cb?code=code-1&state=state-1',
): ConsentServer & { answers: ConsentAnswer[] } {
  const answers: ConsentAnswer[] = [];
  return {
    answers,
    ask: () => (asked instanceof Error ? Promise.reject(asked) : Promise.resolve(asked)),
    answer: (_request, answer) => {
      answers.push(answer);
      return answered instanceof Error ? Promise.reject(answered) : Promise.resolve(answered);
    },
  };
}
