// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The app the switcher's route tests browse (#245): Acme and Quillbrook as the copy's workspaces, the people entered by
 * name (Ola, Acme's owner, and Omar) in both, and the rows the browser is answered.
 */
import { EntryService } from '../src/application/entry.ts';
import { WorkspaceSwitcher } from '../src/application/switcher.ts';
import { nameEmail } from '../src/domain/enteredNames.ts';
import type { Addressed, Membership } from '../src/application/workspacePorts.ts';
import { makeApp } from '../src/interface/http.ts';
import { oneWorkspace } from '../src/interface/requestWorkspace.ts';
import type { Lock, Services } from '../src/interface/services.ts';
import { makeKeptWorkspace, openCopy } from './copying.ts';
import { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { MemoryEnteredNames } from './naming.ts';
import { folder, KeptReports, services } from './serving.ts';
import { browsing, makeMembership, MemorySwitcherWorkspaces, type Browser } from './switching.ts';

/** The switcher's app: the app itself, its page's folder, and the workspaces it meets. */
interface SwitcherApp {
  readonly app: ReturnType<typeof makeApp>;
  readonly root: string;
  readonly workspaces: MemorySwitcherWorkspaces;
}

/** Where the people entered by name belong: Acme's owner and a member of Quillbrook. */
function makeNamedMemberships(): Membership[] {
  return [
    makeMembership({ id: 'workspace-1' }),
    makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' }),
  ];
}

/** Who else belongs where, beside the local person, what the workspace a request is served differs in, the hosts. */
export interface Around {
  readonly others?: Readonly<Record<string, readonly Membership[]>>;
  readonly served?: Partial<Services>;
  /** What a workspace made here differs in. */
  readonly made?: Partial<Services>;
  /** What Quillbrook's services differ in from those a request is served. */
  readonly quillbrook?: Partial<Services>;
  /** The host names and patterns answered besides the machine's own; none by default. */
  readonly hosts?: readonly string[];
  /** The lock on the whole copy; none by default. */
  readonly lock?: Lock;
}

/** The workspaces by their addresses; nobody is in Lumen Works. */
const ADDRESSED: readonly Addressed[] = [
  { id: 'workspace-1', name: 'Acme', address: 'acme' },
  { id: 'quill-1', name: 'Quillbrook', address: 'quillbrook' },
  { id: 'lumen-1', name: 'Lumen Works', address: 'lumen' },
];

/** The addresses workspaces left, each with the one its workspace has now. */
const LEFT: ReadonlyMap<string, string> = new Map([['old-acme', 'acme']]);

/** The workspace this address leads to; null when none has or had it. */
function ledTo(address: string): Addressed | null {
  return ADDRESSED.find((one) => one.address === (LEFT.get(address) ?? address)) ?? null;
}

/** The app over Acme and Quillbrook as {@link browserOn} browses it, its page's folder and its workspaces. */
export async function switcherApp(over: Partial<Services> = {}, around: Around = {}): Promise<SwitcherApp> {
  const root = folder();
  const base = await services(root, new KeptReports());
  await base.workspace.enter(nameEmail('Ola'));
  const workspaces = new MemorySwitcherWorkspaces({
    [nameEmail('Ola')]: makeNamedMemberships(),
    [nameEmail('Omar')]: makeNamedMemberships(),
    ...around.others,
  });
  const named = {
    names: new MemoryEnteredNames(),
    belongs: async (email: string) => (await workspaces.allOf(email)).length > 0,
    isIn: async (id: string, email: string) => (await workspaces.memberIn(id, email)) !== null,
    isShut: () => Promise.resolve(false),
    holdsNone: () => Promise.resolve(false),
    claim: () => Promise.resolve(),
  };
  const first = { ...base, entry: new EntryService(base.workspace, named), ...over };
  const acme = { ...first, ...around.served };
  const { copy } = await openCopy(
    new MemoryWorkspaces({ ...makeKeptWorkspace({ name: 'Quillbrook' }), id: 'quill-1', address: 'quillbrook' }),
  );
  const beside = new Map([
    ['quill-1', { ...acme, workspace: copy, ...around.quillbrook }],
    ['made-1', { ...acme, ...around.made }],
  ]);
  const served = {
    ...oneWorkspace(first),
    forPerson: (_: string, asked: string | null) => Promise.resolve(beside.get(asked ?? '') ?? acme),
    of: (id: string) => Promise.resolve(id === 'workspace-1' ? first : (beside.get(id) ?? null)),
    at: (address: string) => Promise.resolve(ledTo(address)),
    switcher: new WorkspaceSwitcher(workspaces),
  };
  const site = { static: root, hosts: new Set(around.hosts), lock: around.lock ?? null };
  return { app: makeApp(first, site, served), root, workspaces };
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
  return browsing((await switcherApp(over, around)).app, kept);
}

/** A row as the browser is answered it: Acme, under Ola's name, its owner's, entered today, not open. */
export function makeListedRow(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const row = { id: 'workspace-1', name: 'Acme', address: 'acme', logo: null, email: null, person: 'Ola' };
  return { ...row, role: 'owner', members: 1, lastIn: '2026-12-07', current: false, expired: false, ...over };
}

/** The switcher's rows as the browser is answered. */
export async function listed(browser: Browser): Promise<unknown> {
  const [, answer] = await browser({ path: '/api/workspaces' });
  return answer;
}
