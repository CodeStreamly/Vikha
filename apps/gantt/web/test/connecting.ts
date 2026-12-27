// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for connecting AI clients, invented: a connected client, and fakes of the connections and the
 * consent window's server.
 */
import type { ConsentAnswer, ConsentAsk, ConsentServer } from '../src/application/consent.ts';
import type { ConnectedClients, ConnectionsStore } from '../src/application/connections.ts';
import type { ClientRights, Connection } from '../src/application/ports.ts';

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

/** What the consent window's server is asked about the Acme Agent by a person of two workspaces, Lumen Works open; `over` changes some of it. */
export function makeConsentAsk(over: Partial<ConsentAsk> = {}): ConsentAsk {
  return {
    client: 'Acme Agent',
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
