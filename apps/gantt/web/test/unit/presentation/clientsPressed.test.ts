// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections as a person sees and presses it: the vendored GanttApp over the page's own keeper, each
 * state a workspace's row can be in and what may be done in it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ClientSpace } from '../../../../design-system/index.d.ts';
import { PlacesChangedError } from '../../../src/application/connections.ts';
import type { Connection } from '../../../src/application/ports.ts';
import { makeAway, makeConnection, makePlace, placesSaid } from '../../connecting.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { openDrawnClients } from '../../drawnClients.ts';
import { makeEmail } from '../../fixtures.ts';

const design = await openDesignSystem();

/** Settings → Connections over these clients at the server. */
function openRows(
  clients: Connection[],
  setup?: Parameters<typeof openDrawnClients>[2],
): ReturnType<typeof openDrawnClients> {
  return openDrawnClients(design, clients, setup);
}

/** Lumen Works; `over` changes some of it. */
function makeLumen(over: Partial<ClientSpace> = {}): ClientSpace {
  return makePlace({ id: 'lumen-1', name: 'Lumen Works', ...over });
}

/** The Acme Agent in these workspaces, by the key of its connection. */
function makeAgent(places: ClientSpace[], over: Partial<Connection> = {}): Connection {
  return makeConnection({ key: 'client-2', places, ...over });
}

/** The client reading Acme and recording in Lumen Works. */
function makeBoth(): Connection {
  return makeAgent([makePlace({ rights: 'read' }), makeLumen({ rights: 'propose' })]);
}

void test('AC5: a client is shown once with its workspaces under it, each with its rights and «Disconnect»', async () => {
  const { page } = await openRows([makeBoth()]);
  const words = page.words();
  assert.equal(words.split('Acme Agent').length, 2);
  assert.match(words, /Acme Agent.*Disconnect from all.*Acme.*Read only.*Disconnect.*Lumen Works.*Disconnect/u);
  await page.leave();
});

void test('AC6: rights changed in one workspace change that one alone, the others sent as they are', async () => {
  const { page, asked } = await openRows([makeBoth()]);
  await page.press('Read and record', 'What it may do in Acme');
  assert.deepEqual(asked(), ['move grant-1 [acme-1 read, lumen-1 propose] -> [acme-1 propose, lumen-1 propose]']);
  await page.press('Read only', 'What it may do in Acme');
  assert.equal(asked()[1], 'move grant-1 [acme-1 propose, lumen-1 propose] -> [acme-1 read, lumen-1 propose]');
  await page.leave();
});

void test('AC6: «Disconnect» in one workspace takes it out of that one; the last one ends the client', async () => {
  const { page, asked } = await openRows([makeBoth()]);
  await page.press('Disconnect: Lumen Works');
  assert.match(page.words(), /Acme Agent/u);
  assert.doesNotMatch(page.words(), /Lumen Works/u);
  await page.press('Disconnect: Acme');
  assert.deepEqual(asked(), [
    'move grant-1 [acme-1 read, lumen-1 propose] -> [acme-1 read]',
    'move grant-1 [acme-1 read] -> []',
  ]);
  assert.doesNotMatch(page.words(), /Acme Agent/u);
  await page.leave();
});

void test('AC6: a client taken out of the open workspace stays in its block with the others, and is changed there', async () => {
  const { page, asked } = await openRows([makeBoth()]);
  await page.press('Disconnect: Acme');
  assert.match(page.words(), /Acme Agent.*Lumen Works/u);
  await assert.rejects(page.press('Disconnect: Acme'), /No button says/u);
  await page.press('Read only', 'What it may do in Lumen Works');
  assert.deepEqual(asked(), [
    'move grant-1 [acme-1 read, lumen-1 propose] -> [lumen-1 propose]',
    'move grant-1-lumen-1 [lumen-1 propose] -> [lumen-1 read]',
  ]);
  await page.leave();
});

void test('AC6: taken out of the last workspace known here, a client that works elsewhere is no more in the list', async () => {
  const { page, asked } = await openRows([makeAgent([makePlace({ rights: 'read' })], { elsewhere: true })]);
  await page.press('Disconnect: Acme');
  assert.deepEqual([asked(), page.words().includes('Acme Agent')], [['move grant-1 [acme-1 read] -> []'], false]);
  await page.leave();
});

void test('AC6: «Disconnect from all» asks first, then ends the client everywhere', async () => {
  const { page, asked } = await openRows([makeAgent([makePlace({ rights: 'read' })], { elsewhere: true })]);
  assert.match(page.words(), /Also works where this browser is not signed in/u);
  await page.press('Disconnect from all: Acme Agent');
  assert.match(page.words(), /Disconnect Acme Agent from all workspaces\?/u);
  assert.deepEqual(asked(), []);
  await page.press('Disconnect');
  assert.deepEqual([asked(), page.words().includes('Acme Agent')], [['end grant-1'], false]);
  await page.leave();
});

void test('AC6: a workspace signed out gives less access at once, and more only by its own sign-in', async () => {
  const { page, asked, left } = await openRows([
    makeAgent([makePlace({ rights: 'read' }), makeLumen({ rights: 'propose', expired: true })]),
  ]);
  await assert.rejects(page.press('Read only', 'What it may do in Lumen Works'), /No button says/u);
  await page.press('Sign in: Lumen Works');
  assert.deepEqual(
    left.map(([way, { asked: id, client, chosen }]) => [way, id, client, placesSaid(chosen)]),
    [['google', 'lumen-1', 'client-2', '[lumen-1 propose]']],
  );
  await page.leave();
  const again = await openRows([
    makeAgent([makePlace({ rights: 'read' }), makeLumen({ rights: 'propose', expired: true })]),
  ]);
  await again.page.press('Leave read only: Lumen Works');
  await again.page.press('Disconnect: Lumen Works');
  assert.deepEqual(again.asked(), [
    'move grant-1 [acme-1 read, lumen-1 propose] -> [acme-1 read, lumen-1 read]',
    'move grant-1 [acme-1 read, lumen-1 read] -> [acme-1 read]',
  ]);
  assert.deepEqual([asked(), again.left], [[], []]);
  await again.page.leave();
});

void test('AC6: where the person is a client their AI client is given less access or none, never more', async () => {
  const closed = makeLumen({ rights: 'propose', role: 'client', off: 'role' });
  const { page, asked } = await openRows([makeAgent([makePlace({ rights: 'read' }), closed])]);
  assert.match(page.words(), /You are a client here: only the team can connect an AI client/u);
  await assert.rejects(page.press('Read and record', 'What it may do in Lumen Works'), /No button says/u);
  await assert.rejects(page.press('Sign in: Lumen Works'), /No button says/u);
  await page.press('Leave read only: Lumen Works');
  assert.deepEqual(asked(), ['move grant-1 [acme-1 read, lumen-1 propose] -> [acme-1 read, lumen-1 read]']);
  await page.leave();
});

void test('AC5: «Add a workspace» offers those the client is not in, and adds the ones ticked, to read only', async () => {
  const closed = makePlace({ id: 'north-1', name: 'Northwind', role: 'client', off: 'role' });
  const { page, asked } = await openRows([makeAgent([makePlace({ rights: 'propose' }), makeLumen(), closed])]);
  await page.press('Add a workspace: Acme Agent');
  assert.deepEqual(page.boxes(), ['Lumen Works']);
  await page.press('Add');
  assert.deepEqual([asked(), page.words().includes('Choose at least one workspace')], [[], true]);
  await page.tick('Lumen Works');
  await page.press('Add');
  assert.deepEqual(asked(), ['move grant-1 [acme-1 propose] -> [acme-1 propose, lumen-1 read]']);
  await page.leave();
});

void test('AC6: one more workspace needs its own sign-in: the choice goes with the person and is taken up on the way back', async () => {
  const out = makeAgent([makePlace({ rights: 'read' }), makeLumen({ expired: true })]);
  const { page, left } = await openRows([out]);
  await page.press('Add a workspace: Acme Agent');
  assert.deepEqual(page.boxes(), []);
  await page.press('Sign in: Lumen Works');
  const [way, choice] = left[0] ?? [];
  assert.deepEqual([way, choice?.live, choice?.chosen], ['google', ['acme-1'], [{ id: 'lumen-1', rights: 'read' }]]);
  await page.leave();
  const came = { hasSignedIn: true, email: makeEmail(), workspace: 'lumen-1' };
  const back = makeAway({ client: 'client-2', chosen: [{ id: 'lumen-1', rights: 'read' }], came });
  const again = await openRows([makeAgent([makePlace({ rights: 'read' }), makeLumen()])], { back });
  assert.match(again.page.words(), /Added to the choice: Lumen Works/u);
  assert.deepEqual([again.page.boxes(), again.asked()], [['Lumen Works*'], []]);
  await again.page.press('Add');
  assert.deepEqual(again.asked(), ['move grant-1 [acme-1 read] -> [acme-1 read, lumen-1 read]']);
  await again.page.leave();
});

void test('AC6: a list that changed meanwhile is drawn as it is, nothing saved, and it is said', async () => {
  const fresh = [makePlace({ rights: 'read' }), makeLumen()];
  const failure = new PlacesChangedError('The workspaces changed', fresh);
  const { page } = await openRows([makeBoth()], { failure });
  await page.press('Read and record', 'What it may do in Acme');
  assert.match(page.words(), /The list has changed and nothing was saved: check it and try again/u);
  await assert.rejects(page.press('Disconnect: Lumen Works'), /No button says/u);
  await page.leave();
});

void test('AC6: a refused change says why in its own row and leaves the rights as they were', async () => {
  const { page, asked } = await openRows([makeBoth()], { failure: new Error('Not yours to change') });
  await page.press('Read and record', 'What it may do in Acme');
  assert.match(page.words(), /Not saved: Not yours to change.*Lumen Works/u);
  await page.press('Read and record', 'What it may do in Acme');
  assert.equal(asked()[1], 'move grant-1 [acme-1 read, lumen-1 propose] -> [acme-1 propose, lumen-1 propose]');
  await page.leave();
});

void test('AC7: a workspace made later stands in no client’s rows until it is added', async () => {
  const { page } = await openRows([makeAgent([makePlace({ rights: 'read' }), makeLumen()])]);
  assert.doesNotMatch(page.words(), /Lumen Works/u);
  await page.leave();
});

void test('AC5: another person’s client, whose workspaces are not told, stays one row with its rights here', async () => {
  const { page, asked } = await openRows([makeConnection({ allowedBy: 'Omar' })]);
  assert.match(page.words(), /Acme Agent · Omar/u);
  assert.doesNotMatch(page.words(), /Add a workspace/u);
  await page.press('Read and record');
  assert.deepEqual(asked(), ['change grant-1 propose']);
  await page.leave();
});
