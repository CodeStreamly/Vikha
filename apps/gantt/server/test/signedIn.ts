// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The app with sign-in set up over a copy in memory, Dana signed in with `access-1`, for the interface tests. */
import { SignInService } from '../src/application/signIn.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import type { Fixed } from '../src/domain/settingsRunning.ts';
import { makeApp } from '../src/interface/http.ts';
import type { Services } from '../src/interface/services.ts';
import { CountingSecrets } from './access.ts';
import { calendarOver } from './connecting.ts';
import { openKeptCopy, type MemoryCopy } from './copying.ts';
import { invitationsIn } from './inviting.ts';
import { copyOver, MemoryMembers } from './memoryMembers.ts';
import { folder, KeptReports, services } from './serving.ts';
import { makeSignedIn, MemoryIdentities } from './signingIn.ts';

/** The app and what a test reaches into behind it: the copy and the sign-in server. */
interface SignedInApp {
  readonly memory: MemoryCopy;
  readonly identities: MemoryIdentities;
  readonly app: ReturnType<typeof makeApp>;
}

/** What a test changes in the app: the environment's settings, and services swapped in. */
interface Changed {
  readonly fixed?: Fixed;
  readonly swapped?: Partial<Services>;
  /** The page's folder: an empty one unless a test gives one. */
  readonly root?: string;
  /** The host names answered besides this machine's: a public one makes it a copy on a server; none by default. */
  readonly hosts?: readonly string[];
}

/**
 * The app over a copy owned by this email, its members as kept, Dana signed in with `access-1`, its environment
 * setting `fixed`, these services swapped in, its page in `root` and answering `hosts`.
 */
export async function makeSignedInApp(
  owner: string,
  members = new MemoryMembers(),
  { fixed = {}, swapped = {}, root = folder(), hosts = [] }: Changed = {},
): Promise<SignedInApp> {
  const [memory, identities] = [await openKeptCopy({}, fixed), new MemoryIdentities()];
  identities.live.set('access-1', makeSignedIn());
  await memory.copy.enter(owner);
  const signIn = new SignInService(identities, new CountingSecrets(), memory.door);
  const reports = new KeptReports();
  const served = { ...(await services(root, reports)), ...swapped };
  const team = new TeamAccess(copyOver(memory.copy, served.plan), members);
  const parts = { workspace: memory.copy, calendar: calendarOver(memory.copy, reports), signIn, team };
  const over = { ...parts, invitations: invitationsIn(team, members), ...swapped };
  const app = makeApp({ ...served, ...over }, { static: root, hosts: new Set(hosts) });
  return { memory, identities, app };
}

/** Send a request as Dana: a GET without a body, else this method with the body. */
export type Send = (path: string, method?: string, body?: string) => Promise<readonly [number, unknown]>;

/** Requests to this app as Dana, signed in with `access-1`. */
export function sendingAsDana({ app }: Pick<SignedInApp, 'app'>): Send {
  return async (path, method = 'GET', body = '') => {
    const headers = {
      ...{ Host: '127.0.0.1', 'Content-Type': 'application/json', 'Content-Length': String(body.length) },
      Cookie: 'vikha_access=access-1',
    };
    const answer = await app.fetch(
      new Request(`http://127.0.0.1${path}`, { method, headers, body: method === 'GET' ? null : body }),
    );
    return [answer.status, await answer.json()];
  };
}

/** The app over a copy owned by this email, its members as kept, its environment setting these, Dana signed in. */
export async function asDana(owner: string, members = new MemoryMembers(), fixed: Fixed = {}): Promise<Send> {
  return sendingAsDana(await makeSignedInApp(owner, members, { fixed }));
}
