// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The app the switcher's route tests browse (#245): Acme and Quillbrook as the copy's workspaces, the local person in
 * both, and the rows the browser is answered.
 */
import { WorkspaceSwitcher } from '../src/application/switcher.ts';
import type { Membership } from '../src/application/workspacePorts.ts';
import { makeApp } from '../src/interface/http.ts';
import type { Services } from '../src/interface/services.ts';
import { makeKeptWorkspace, openCopy } from './copying.ts';
import { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { folder, KeptReports, services } from './serving.ts';
import { browsing, makeMembership, MemorySwitcherWorkspaces, type Browser } from './switching.ts';

/** The email a local copy's one person is known by. */
function makeLocalEmail(): string {
  return 'owner@vikha.localhost';
}

/** Who else belongs where, beside the local person, and what the workspace a request is served differs in. */
interface Around {
  readonly others?: Readonly<Record<string, readonly Membership[]>>;
  readonly served?: Partial<Services>;
}

/**
 * The app over Acme and Quillbrook as the copy's workspaces, and a browser on it holding these cookies; the local
 * person and the others belong where the memberships say.
 */
export async function browserOn(
  over: Partial<Services> = {},
  kept: Readonly<Record<string, string>> = {},
  around: Around = {},
): Promise<Browser> {
  const root = folder();
  const first = { ...(await services(root, new KeptReports())), ...over };
  const acme = { ...first, ...around.served };
  const { copy } = await openCopy(
    new MemoryWorkspaces({ ...makeKeptWorkspace({ name: 'Quillbrook' }), id: 'quill-1' }),
  );
  const quill = { ...acme, workspace: copy };
  const workspaces = new MemorySwitcherWorkspaces({
    [makeLocalEmail()]: [
      makeMembership({ id: 'workspace-1' }),
      makeMembership({ id: 'quill-1', name: 'Quillbrook', role: 'member' }),
    ],
    ...around.others,
  });
  const served = {
    first: () => first,
    forPerson: (_: string, asked: string | null) => Promise.resolve(asked === 'quill-1' ? quill : acme),
    switcher: new WorkspaceSwitcher(workspaces),
  };
  return browsing(makeApp(first, { static: root, hosts: new Set() }, served), kept);
}

/** The switcher's rows as the browser is answered. */
export async function listed(browser: Browser): Promise<unknown> {
  const [, answer] = await browser({ path: '/api/workspaces' });
  return answer;
}
