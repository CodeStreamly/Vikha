// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent key's part of the workspace's settings (#417), as the vendored page draws what this page gives it: the acts
 * the key's state allows its owner, and no such part for anybody else.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupOf } from '../../../src/application/setupParts.ts';
import { openAgentKey } from '../../../src/presentation/agentKey.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan, reporter } from '../../fixtures.ts';
import { fakeKeys, makeKeptState, makeKeyState } from '../../keys.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { makeRights, makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();

/** The acts on a key, by the words on their buttons. */
const ACTS = ['Issue a key', 'Replace the key', 'Remove the key'];

/** Which of these the settings, open on the key's part, offer its owner, or a manager in it, while the key is so. */
async function offered(role: 'owner' | 'member', state = makeKeyState()): Promise<string[]> {
  const { window, buttons } = makeDrawnWindow(design, 'portfolio?setup=workspace:agentkey');
  const source = fakeKeys(state);
  const deps = { source, workspace: role === 'owner' ? 'acme-1' : null, reporter: reporter(), redraw: () => undefined };
  const part = openAgentKey(deps);
  await part.opened;
  const workspace = workspaceSetupProps(setupOf(makeWorkspaceView(), null), () => Promise.reject(new Error('unused')));
  const signedIn = makeSignedInHere({ role, rights: makeRights({ role: role === 'owner' ? 'owner' : 'manager' }) });
  const page = { ...makePageDeps(window), signedIn, workspace: () => workspace, connections: part.props };
  mountPage(page)({ plan: plan(), strip: '', state: 'ready' }, {});
  return buttons().filter((button) => ACTS.includes(button));
}

void test('the owner is offered a first key where there is none, and to replace or remove the one kept', async () => {
  assert.deepEqual(
    [await offered('owner'), await offered('owner', makeKeptState())],
    [['Issue a key'], ['Replace the key', 'Remove the key']],
  );
});

void test('a manager in the workspace has no such part', async () => {
  assert.deepEqual(await offered('member'), []);
});
