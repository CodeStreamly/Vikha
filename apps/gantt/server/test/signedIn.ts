// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The app with sign-in set up over a copy in memory, Dana signed in with `access-1`, for the interface tests. */
import { SignInService } from '../src/application/signIn.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import { makeApp } from '../src/interface/http.ts';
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

/** The app over a copy owned by this email, its members as kept, Dana signed in with `access-1`. */
export async function makeSignedInApp(owner: string, members = new MemoryMembers()): Promise<SignedInApp> {
  const [memory, identities] = [await openKeptCopy(), new MemoryIdentities()];
  identities.live.set('access-1', makeSignedIn());
  await memory.copy.enter(owner);
  const root = folder();
  const signIn = new SignInService(identities, new CountingSecrets(), memory.copy);
  const team = new TeamAccess(memory.copy, members);
  const app = makeApp(
    { ...(await services(root, new KeptReports())), workspace: memory.copy, signIn, team },
    { static: root, hosts: new Set() },
  );
  return { memory, identities, app };
}
