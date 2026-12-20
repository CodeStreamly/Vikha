// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The app with sign-in set up over a copy in memory, Dana signed in with `access-1`, for the interface tests. */
import { SignInService } from '../src/application/signIn.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import type { Fixed } from '../src/domain/workspaceChange.ts';
import { makeApp } from '../src/interface/http.ts';
import type { Services } from '../src/interface/services.ts';
import { CountingSecrets } from './access.ts';
import { MemoryMembers, openKeptCopy, type MemoryCopy } from './copying.ts';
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
}

/**
 * The app over a copy owned by this email, its members as kept, Dana signed in with `access-1`, its environment
 * setting `fixed` and these services swapped in.
 */
export async function makeSignedInApp(
  owner: string,
  members = new MemoryMembers(),
  { fixed = {}, swapped = {} }: Changed = {},
): Promise<SignedInApp> {
  const [memory, identities] = [await openKeptCopy({}, fixed), new MemoryIdentities()];
  identities.live.set('access-1', makeSignedIn());
  await memory.copy.enter(owner);
  const root = folder();
  const signIn = new SignInService(identities, new CountingSecrets(), memory.door);
  const team = new TeamAccess(memory.copy, members);
  const app = makeApp(
    { ...(await services(root, new KeptReports())), workspace: memory.copy, signIn, team, ...swapped },
    { static: root, hosts: new Set() },
  );
  return { memory, identities, app };
}

/** Send a request as Dana: a GET without a body, else this method with the body. */
export type Send = (path: string, method?: string, body?: string) => Promise<readonly [number, unknown]>;

/** The app over a copy owned by this email, its members as kept, its environment setting these, Dana signed in. */
export async function asDana(owner: string, members = new MemoryMembers(), fixed: Fixed = {}): Promise<Send> {
  const { app } = await makeSignedInApp(owner, members, { fixed });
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
