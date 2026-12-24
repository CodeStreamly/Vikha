// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's address in its settings (#387): what follows its own part, whether another is free, and the way to the
 * new one once it is saved.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceSetup } from '../../../../design-system/index.d.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { withAddress } from '../../../src/presentation/workspaceMove.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { reporter } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { makeWorkspaceRow } from '../../signingIn.ts';

/** Acme open at its own address. */
const AT_ACME = makeWorkspaceRow({ url: 'https://acme.vikha.local:8443' });

/** What the page asks and where it goes, over these rows: `lumen` is free, `studio` is not, and `down` fails. */
function makeMoving(rows: readonly WorkspaceRow[] | null) {
  const [went, asked]: [string[], string[]] = [[], []];
  const isFree = (address: string): Promise<boolean> => {
    asked.push(address);
    return address === 'down' ? Promise.reject(new Error('HTTP 500')) : Promise.resolve(address === 'lumen');
  };
  const location = { pathname: '//people', search: '?person=dev-1', hash: '#setup=workspace' };
  const go = (url: string): void => {
    went.push(url);
  };
  const server = { source: { isFree }, reporter: reporter() };
  return { deps: { ...server, rows, window: { location }, go }, went, asked };
}

/** The settings of Acme with its address, over these rows, each save answered `saved`; and where the page went. */
function opened(rows: readonly WorkspaceRow[] | null, saved: (next: WorkspaceSetup) => Promise<WorkspaceSetup>) {
  const { deps, ...seen } = makeMoving(rows);
  const props = withAddress(workspaceSetupProps(setupOf(makeWorkspaceView(), null), saved), deps);
  /** The save of the settings with this address. */
  const save = async (address: string): Promise<unknown> => {
    const next = { ...setupOf(makeWorkspaceView(), null), address };
    return props.onWorkspaceSave?.(next, { action: 'workspace.edit', comment: '', summary: 'Address' });
  };
  return { props, save, ...seen, reported: deps.reporter };
}

/** The server that keeps every save. */
const keeps = (next: WorkspaceSetup): Promise<WorkspaceSetup> => Promise.resolve(next);

void test('AC1: the settings are told what follows the workspace’s own part, as the copy gives its addresses', () => {
  assert.equal(opened([AT_ACME], keeps).props.workspaceAddress?.ending, '.vikha.local:8443');
});

void test('AC3: whether an address is free is asked at the server; a question that fails is reported and rejects', async () => {
  const { props, asked, reported } = opened([AT_ACME], keeps);
  const check = props.workspaceAddress?.onCheck;
  const answers = [await check?.('lumen'), await check?.('studio')];
  await assert.rejects(async () => check?.('down'), /HTTP 500/u);
  assert.deepEqual(
    [answers, asked],
    [
      [{ ok: true }, { ok: false }],
      ['lumen', 'studio', 'down'],
    ],
  );
  assert.equal(reported.reports.length, 1);
});

void test('AC4: a new address saved opens the page the person is at there; the same address leaves them where they are', async () => {
  const { save, went } = opened([AT_ACME], keeps);
  await save('acme');
  const before = [...went];
  await save('lumen');
  assert.deepEqual([before, went], [[], ['https://lumen.vikha.local:8443//people?person=dev-1#setup=workspace']]);
});

/** The server that answers a save with the settings and no address in them. */
const forgets = (next: WorkspaceSetup): Promise<WorkspaceSetup> => {
  const { address: _address, ...kept } = next;
  return Promise.resolve(kept);
};

void test('AC4: a save answered with no address in it leaves the person where they are', async () => {
  const { save, went } = opened([AT_ACME], forgets);
  await save('lumen');
  assert.deepEqual(went, []);
});

void test('AC2, AC3: a save the server refuses goes nowhere, and its reason is the settings’ to say', async () => {
  const { save, went } = opened([AT_ACME], () => Promise.reject(new Error('This address is not available')));
  await assert.rejects(save('lumen'), /not available/u);
  assert.deepEqual(went, []);
});

void test('a copy that gives its workspaces no address, or whose list was not read, shows none in the settings', () => {
  const props = [[makeWorkspaceRow()], null].map((rows) => opened(rows, keeps).props);
  assert.deepEqual(
    props.map((one) => ['workspaceAddress' in one, one.onWorkspaceSave !== undefined]),
    [
      [false, true],
      [false, true],
    ],
  );
});

void test('AC7: one who may not see the settings has no address there either', () => {
  assert.deepEqual(withAddress({}, makeMoving([AT_ACME]).deps), {});
});
