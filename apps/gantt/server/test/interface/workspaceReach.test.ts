// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings saved over HTTP by a person limited to some projects who may edit the settings: they save
 * the automations of their own projects, and are refused 403 what belongs to the whole workspace.
 *
 * @remarks
 * Dana (`access-1`) is a manager of Nadia's workspace who edits its settings. It keeps an automation of the site, one of
 * the app and one for every project.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceChange, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { MemoryMembers, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeSignedInApp, sendingAsDana } from '../signedIn.ts';
import { makeAutomation, makeSaver, makeWindowLeft } from '../workspaces.ts';

/** The automations the workspace keeps: of the site, of the app and for every project. */
const [SITE, APP, EVERY] = [
  makeAutomation({ id: 'site', project: 'site' }),
  makeAutomation({ id: 'app', project: 'app' }),
  makeAutomation({ id: 'every' }),
];

/** What a person limited to some projects is told of an automation for every project. */
const NOT_THEIRS = { error: 'Only a person who sees every project changes an automation for every project' };

/** A save of the settings' window, and the copy it is kept in. */
interface Window {
  readonly save: (change: WorkspaceChange) => Promise<readonly [number, unknown]>;
  readonly memory: MemoryCopy;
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
  const send = sendingAsDana({ app });
  const why = { comment: '', summary: 'Automations' };
  return { save: (workspace) => send('/api/workspace', 'PUT', JSON.stringify({ workspace, why })), memory };
}

/** The automations kept, and how many saves the log holds. */
function keptIn({ store }: MemoryCopy): unknown {
  return [store.kept?.settings.automations, store.log.length];
}

test('a person limited to the site who changes, leaves out or adds an automation for every project saves nothing', async () => {
  const { save, memory } = await opened(['site']);
  const answers = [
    await save(makeWindowLeft({ automations: [SITE, { ...EVERY, on: false }] })),
    await save(makeWindowLeft({ automations: [{ ...SITE, on: false }] })),
    await save(makeWindowLeft({ automations: [SITE, EVERY, makeAutomation({ id: 'more' })] })),
  ];
  assert.deepEqual(answers, Array(3).fill([403, NOT_THEIRS]));
  assert.deepEqual(keptIn(memory), [[SITE, APP, EVERY], 1]);
});

test('a person limited to the site changes and adds its automations, and the others stay as kept', async () => {
  const { save, memory } = await opened(['site']);
  const more = makeAutomation({ id: 'more', project: 'site' });
  const [status] = await save(makeWindowLeft({ automations: [{ ...SITE, on: false }, EVERY, more] }));
  assert.deepEqual([status, keptIn(memory)], [200, [[{ ...SITE, on: false }, EVERY, more, APP], 2]]);
});

test('a person who sees every project and edits the settings changes an automation for every project', async () => {
  const { save, memory } = await opened(undefined);
  const [status] = await save(makeWindowLeft({ automations: [APP, { ...EVERY, on: false }] }));
  assert.deepEqual([status, keptIn(memory)], [200, [[APP, { ...EVERY, on: false }], 2]]);
});
