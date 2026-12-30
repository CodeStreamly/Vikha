// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings saved over HTTP by a person limited to some projects who may edit the settings: they save
 * the automations of their own projects, and are refused 403 what belongs to the whole workspace, its settings and the
 * team's calendar.
 *
 * @remarks
 * Dana (`access-1`) is a manager of Nadia's workspace who edits its settings. It keeps an automation of the site, one of
 * the app and one for every project.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceChange, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { MemoryAccounts } from '../connecting.ts';
import type { MemoryCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { makeSignedInApp, sendingAsDana, type Send } from '../signedIn.ts';
import { makeAutomation, makeSaver, makeWindowLeft } from '../workspaces.ts';

/** The automations the workspace keeps: of the site, of the app and for every project. */
const [SITE, APP, EVERY] = [
  makeAutomation({ id: 'site', project: 'acmewebsite' }),
  makeAutomation({ id: 'app', project: 'app' }),
  makeAutomation({ id: 'every' }),
];

/** What a person limited to some projects is told of what is the whole workspace's: only one who sees every project does it. */
function notTheirs(does: string): readonly [number, unknown] {
  return [403, { error: `Only a person who sees every project ${does}` }];
}

/** Where the team's calendar is connected. */
const CALENDAR = '/api/workspace/calendar';

/** A save of the settings' window, any request of Dana's, and the copy they are kept in, with its calendar service. */
interface Window {
  readonly save: (change: WorkspaceChange) => Promise<readonly [number, unknown]>;
  readonly send: Send;
  readonly memory: MemoryCopy;
  readonly accounts: MemoryAccounts;
}

/** The window of Nadia's workspace open to Dana, who edits its settings and sees these projects. */
async function opened(projects: WorkspaceMember['access']['projects']): Promise<Window> {
  const members = new MemoryMembers();
  const access = { areas: { settings: 'edit' as const }, ...(projects === undefined ? {} : { projects }) };
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', access });
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  const { app, memory } = await makeSignedInApp(makeEmail('nadia'), members);
  const entry = { by: makeEmail('nadia'), comment: '', summary: 'Automations' };
  await memory.copy.change(makeWindowLeft({ automations: [SITE, APP, EVERY] }), entry, makeSaver());
  const [send, accounts] = [sendingAsDana({ app }), new MemoryAccounts()];
  memory.connecting.accounts = () => accounts;
  const why = { comment: '', summary: 'Automations' };
  return {
    save: (workspace) => send('/api/workspace', 'PUT', JSON.stringify({ workspace, why })),
    send,
    memory,
    accounts,
  };
}

/** The automations kept, and how many saves the log holds. */
function keptIn({ store }: MemoryCopy): unknown {
  return [store.kept?.settings.automations, store.log.length];
}

test('a person limited to the site who changes, leaves out or adds an automation for every project saves nothing', async () => {
  const { save, memory } = await opened(['acmewebsite']);
  const answers = [
    await save(makeWindowLeft({ automations: [SITE, { ...EVERY, on: false }] })),
    await save(makeWindowLeft({ automations: [{ ...SITE, on: false }] })),
    await save(makeWindowLeft({ automations: [SITE, EVERY, makeAutomation({ id: 'more' })] })),
  ];
  assert.deepEqual(answers, Array(3).fill(notTheirs('changes an automation for every project')));
  assert.deepEqual(keptIn(memory), [[SITE, APP, EVERY], 1]);
});

test('a person limited to the site changes and adds its automations, and the others stay as kept', async () => {
  const { save, memory } = await opened(['acmewebsite']);
  const more = makeAutomation({ id: 'more', project: 'acmewebsite' });
  const [status] = await save(makeWindowLeft({ automations: [{ ...SITE, on: false }, EVERY, more] }));
  assert.deepEqual([status, keptIn(memory)], [200, [[{ ...SITE, on: false }, EVERY, more, APP], 2]]);
});

test('a person who sees every project and edits the settings changes an automation for every project', async () => {
  const { save, memory } = await opened(undefined);
  const [status] = await save(makeWindowLeft({ automations: [APP, { ...EVERY, on: false }] }));
  assert.deepEqual([status, keptIn(memory)], [200, [[APP, { ...EVERY, on: false }], 2]]);
});

test('a person limited to the site who changes the settings beside an automation of theirs saves neither', async () => {
  const { save, memory } = await opened(['acmewebsite']);
  const before = memory.store.kept;
  const automations = [{ ...SITE, on: false }, EVERY];
  const answers = [
    await save(makeWindowLeft({ automations, name: 'Lumen Works' })),
    await save(makeWindowLeft({ automations, token: 'token-1' })),
    await save(makeWindowLeft({ automations, teamCalendar: 'off' })),
  ];
  assert.deepEqual(answers, Array(3).fill(notTheirs("changes the workspace's settings")));
  assert.deepEqual([memory.store.kept, memory.store.log.length], [before, 1]);
});

test('a person who sees every project and edits the settings changes those of the workspace', async () => {
  const { save, memory } = await opened(undefined);
  const automations = [SITE, APP, EVERY];
  const [status] = await save(makeWindowLeft({ automations, name: 'Lumen Works', problems: { to: 'off' } }));
  const { name, settings } = memory.store.kept ?? {};
  assert.deepEqual(
    [status, name, settings?.problems, keptIn(memory)],
    [200, 'Lumen Works', { to: 'off' }, [automations, 2]],
  );
});

test('a person limited to the site connects no calendar of the team, and reads what waits for them as anybody', async () => {
  const { send, accounts } = await opened(['acmewebsite']);
  const [begun, read] = [await send(CALENDAR, 'POST'), await send(CALENDAR)];
  assert.deepEqual([begun, accounts.begun], [notTheirs("connects the team's calendar"), []]);
  assert.deepEqual(read, [404, { error: 'No calendar is being connected; start again' }]);
});

test('a person who sees every project and edits the settings begins connecting the team’s calendar', async () => {
  const { send, accounts } = await opened(undefined);
  const [status] = await send(CALENDAR, 'POST');
  assert.deepEqual([status, accounts.begun.length], [200, 1]);
});
