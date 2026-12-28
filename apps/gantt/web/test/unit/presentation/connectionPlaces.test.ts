// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections of an open page by a client's workspaces: a move drawn as the server kept it, one refused drawn
 * with the workspaces as they are, and leaving for a sign-in with the choice brought back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConnectionsKeeper, PlacesChangedError } from '../../../src/application/connections.ts';
import type { AwayChoice } from '../../../src/application/awayChoice.ts';
import { openClients } from '../../../src/presentation/connections.ts';
import type { SigningAway } from '../../../src/presentation/signInAway.ts';
import { fakeConnections, makeAway, makeConnection, makePlace, makeSigning } from '../../connecting.ts';
import { makeEmail, reporter } from '../../fixtures.ts';

/** The Acme Agent in Acme, to read; Lumen Works with its sign-in over. */
const PLACED = makeConnection({
  places: [makePlace({ rights: 'read' }), makePlace({ id: 'lumen-1', expired: true })],
});

/** The page over that client, opened, with every state it drew: the client's rights in each workspace. */
async function makeOpened(signing: SigningAway, failure: Error | null = null, clients = [PLACED]) {
  const [store, drawn] = [fakeConnections(clients, failure, 'changes'), [] as unknown[]];
  const redraw = (): void => {
    drawn.push(here.props().mcp?.clients.map(({ places }) => places?.map(({ rights }) => rights)));
  };
  const keeper = new ConnectionsKeeper(store, 'https://vikha.acme.example');
  const here = openClients(keeper, { reporter: reporter(), redraw, signing });
  await here.opened;
  return { store, drawn, here };
}

/** What the design's type of a workspace chosen also asks for, which the server does not take. */
const UNREAD = { client: 'other', person: null, at: '2026-12-03', last: null } as const;
/** Acme from reading to recording. */
const MORE = {
  workspaces: [{ ...UNREAD, id: 'acme-1', rights: 'propose' as const }],
  was: [{ ...UNREAD, id: 'acme-1', rights: 'read' as const }],
};

void test('AC6: a move and an end are drawn as the server kept them', async () => {
  const { store, drawn, here } = await makeOpened(makeSigning());
  await here.props().onMcpPlaces?.('grant-1', MORE);
  await here.props().onMcpDisconnect?.('grant-1');
  assert.deepEqual(store.calls, ['list', 'move grant-1 [acme-1 read] -> [acme-1 propose]', 'end grant-1']);
  assert.deepEqual(drawn, [[['read', null]], [['propose', null]], []]);
});

void test('AC6: a move refused because the workspaces changed is drawn with them as they are, any other leaves the page', async () => {
  const changed = new PlacesChangedError('Moved', [makePlace({ rights: 'propose' })]);
  const moved = await makeOpened(makeSigning(), changed);
  await assert.rejects(moved.here.props().onMcpPlaces?.('grant-1', MORE) ?? Promise.resolve(), changed);
  const failed = await makeOpened(makeSigning(), new Error('HTTP 500'));
  await assert.rejects(failed.here.props().onMcpPlaces?.('grant-1', MORE) ?? Promise.resolve(), /HTTP 500/u);
  assert.deepEqual([moved.drawn, failed.drawn], [[[['read', null]], [['propose']]], [[['read', null]]]]);
});

void test('AC5: «Sign in» leaves with the client, its choice, where the person is and what they are signed in to', async () => {
  const left: [string, AwayChoice][] = [];
  const { here } = await makeOpened(makeSigning({}, left));
  const asked = { client: 'grant-1', workspaces: [...MORE.workspaces] };
  await here.props().onMcpSignIn?.('lumen-1', asked);
  await here.props().onMcpSignIn?.(null, { client: 'grant-9', workspaces: [] });
  const chosen = [{ id: 'acme-1', rights: 'propose' as const }];
  assert.deepEqual(left, [
    ['google', makeAway({ chosen })],
    ['google', makeAway({ asked: null, client: 'grant-9', live: [], chosen: [] })],
  ]);
});

void test('AC5: with no way in there is no «Sign in»', async () => {
  const { here } = await makeOpened(makeSigning({ way: () => null }));
  assert.deepEqual([here.props().onMcpSignIn, here.props().mcp?.clients.length], [undefined, 1]);
});

/** How the sign-in ended: by Ola, who is not in Lumen Works. */
const CAME = { hasSignedIn: true, email: makeEmail('ola'), workspace: 'acme-1' };

void test('AC5: a choice brought back comes with the first clients, and how its sign-in ended', async () => {
  const { here } = await makeOpened(makeSigning({ left: makeAway({ came: CAME }) }), null, [
    makeConnection({ id: 'grant-2', places: [makePlace({ id: 'lumen-1' })] }),
    PLACED,
  ]);
  const { mcpChosen } = here.props();
  assert.deepEqual(
    [mcpChosen?.client, mcpChosen?.workspaces.map(({ id, rights }) => [id, rights]), mcpChosen?.back],
    ['grant-1', [['acme-1', 'read']], { id: 'lumen-1', ok: false, email: makeEmail('ola'), why: 'not-a-member' }],
  );
});

void test('AC5: a choice for a client gone meanwhile, or another person’s, is not brought back', async () => {
  const signing = makeSigning({ left: makeAway({ came: CAME }) });
  const opened = [
    await makeOpened(signing, null, []),
    await makeOpened(signing, null, [makeConnection()]),
    await makeOpened(makeSigning({ left: makeAway() })),
  ];
  assert.deepEqual(
    opened.map(({ here }) => 'mcpChosen' in here.props()),
    [false, false, false],
  );
});
