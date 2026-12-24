// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The app of a copy whose own sign-in client is kept, replaced or removed while it runs, asked without a socket.
 *
 * @remarks
 * The provider is in memory (`ownSignIn.ts`) and says Dana of Acme came, who is on the team of the copy's workspace,
 * unless a test says who does before the client is taken into use.
 */
import type { JWTPayload } from 'jose';
import { OwnSignIn } from '../src/application/ownSignIn.ts';
import type { ClientInUse } from '../src/application/signInTrialPorts.ts';
import { SignInService } from '../src/application/signIn.ts';
import { doorOf } from '../src/application/signInDoor.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { makeApp } from '../src/interface/http.ts';
import { CountingSecrets } from './access.ts';
import { followedOver, type MemoryFeed } from './changing.ts';
import { calendarOver, MemoryAccounts, type MemoryConnecting } from './connecting.ts';
import { openKeptCopy, type MemoryCopy } from './copying.ts';
import { makeEntry } from './naming.ts';
import { makeClaims, makeGoogle, MemoryProvider, MemorySessions } from './ownSignIn.ts';
import { folder, KeptReports, services } from './serving.ts';
import { MemoryClients, MemoryTrialProvider, setupOver, type MemoryTrials } from './signInClients.ts';
import { NOBODY } from './signingIn.ts';

/** A request to the copy: its address, its method (a POST with a body, else a GET, unless said), cookies and body. */
interface Sent {
  readonly url: string;
  readonly method?: string;
  readonly cookie?: string;
  readonly body?: unknown;
}

/**
 * The copy: its app and how it answers a request, its workspace, its own client, whom its provider signs for with it, the one on trial and the provider asked about it, the sessions it
 * gives, the feed its streams hear and its calendar.
 */
interface ChangingCopy {
  readonly app: ReturnType<typeof makeApp>;
  readonly send: (sent: Sent) => Promise<Response>;
  readonly memory: MemoryCopy;
  readonly signs: { claims: JWTPayload };
  readonly own: OwnSignIn;
  readonly trials: MemoryTrials;
  readonly provider: MemoryTrialProvider;
  readonly sessions: MemorySessions;
  readonly feed: MemoryFeed;
  readonly connecting: MemoryConnecting;
}

/** The sign-in of the client kept among these, its sessions, and whom its provider signs for. */
async function openOwn(clients: MemoryClients): Promise<Pick<ChangingCopy, 'own' | 'sessions' | 'signs'>> {
  const [sessions, signs] = [new MemorySessions(), { claims: {} as JWTPayload }];
  const own = await OwnSignIn.open(clients, (kept) => {
    const from = new MemoryProvider(makeClaims({ aud: kept.id, ...signs.claims }));
    sessions.client = kept.id;
    const { google } = makeGoogle(from, { client: kept, sessions });
    return { identities: google, calendars: new MemoryAccounts(kept.id) };
  });
  return { own, sessions, signs };
}

/** The copy that answers these host names beside its machine's, keeping this client (none by default). */
export async function openChangingCopy(
  client: ClientInUse | null = null,
  ...hosts: readonly string[]
): Promise<ChangingCopy> {
  const [root, reports] = [folder(), new KeptReports()];
  const memory = await openKeptCopy();
  const { copy: workspace, members, connecting } = memory;
  const [clients, provider] = [new MemoryClients(client), new MemoryTrialProvider()];
  const { trials } = clients;
  const { own, sessions, signs } = await openOwn(clients);
  connecting.accounts = () => own.calendars();
  const over = await services(root, reports);
  const team = new TeamAccess(workspace, members);
  const belongs = async (email: string): Promise<boolean> => (await team.memberOf(email))?.state === 'active';
  const door = doorOf(workspace, { ...NOBODY, belongs });
  const { changes, feed } = followedOver({ ...over, workspace, team });
  const running = {
    ...{ ...over, workspace, team, changes, entry: makeEntry(workspace) },
    ...{ calendar: calendarOver(workspace, reports), signInSetup: setupOver({ own, trials, provider }).setup },
    get signIn(): SignInService | null {
      const identities = own.identities();
      return identities === null ? null : new SignInService(identities, new CountingSecrets(), door);
    },
  };
  const app = makeApp(running, { static: root, hosts: new Set(hosts.length === 0 ? ['vikha.local'] : hosts) });
  const send = async ({ url, method, cookie = '', body }: Sent): Promise<Response> => {
    const text = body === undefined ? null : JSON.stringify(body);
    const headers = {
      ...{ Host: new URL(url).host, Cookie: cookie },
      ...{ 'Content-Type': 'application/json', 'Content-Length': String(text?.length ?? 0) },
    };
    return app.fetch(new Request(url, { method: method ?? (text === null ? 'GET' : 'POST'), headers, body: text }));
  };
  return { app, send, memory, signs, own, trials, provider, sessions, feed, connecting };
}
