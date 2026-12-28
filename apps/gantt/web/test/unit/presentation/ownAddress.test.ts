// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own address where workspaces have theirs (#709): it leads to the one workspace a person has, or shows the
 * list or the steps, and opens none itself; where they have none it opens the workspace, as before, and so it does when
 * the workspaces cannot be read, or the browser holds an old lone session.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readWorkspaces, type WorkspaceRow } from '../../../src/application/workspaces.ts';
import { waysOn } from '../../../src/presentation/leading.ts';
import { LUMEN, makeAsides, makeDanas, makeInNone } from '../../asiding.ts';
import { reporter } from '../../fixtures.ts';
import { makeWaitingInvitation } from '../../inviting.ts';
import { makeAddress } from '../../mounting.ts';
import {
  fakeWorkspaceSource,
  makeNewWorkspace,
  makePress,
  makeRefusal,
  makeSignedInPerson,
  makeTwoWorkspaceRows,
} from '../../signingIn.ts';

/** Acme, the one opened last, and Lumen Works, each at its own address. */
function makePlaced(): WorkspaceRow[] {
  return makeTwoWorkspaceRows().map((row, at) => ({ ...row, url: at === 0 ? 'https://acme.vikha.local' : LUMEN }));
}

/** A view of the plan asked for at the copy's own address. */
const VIEW = { search: '?person=dev-1', hash: '#/portfolio' };

void test('AC1: at the copy’s own address the one workspace a person has is opened at its own, on the page asked for', async () => {
  const seen: unknown[] = [];
  for (const row of [makePlaced(), makePlaced().map((one) => ({ ...one, current: false }))]) {
    const { asides, picked, steps } = makeAsides([], [], VIEW);
    seen.push([await asides.choose(makeDanas(), row.slice(0, 1), null), picked, steps]);
  }
  const led = [true, [], ['read invitations', 'led to https://acme.vikha.local/?person=dev-1#/portfolio']];
  assert.deepEqual(seen, [led, led]);
});

void test('AC1: why a sign-in that ended there was refused goes along, to be said where the plan opens', async () => {
  const { asides, steps } = makeAsides([], [], VIEW);
  const [cancelled, unnamed] = [makeRefusal(), makeRefusal({ kind: null, message: 'Google said no' })];
  await asides.choose(makeDanas(), makePlaced().slice(0, 1), cancelled);
  await asides.choose(makeDanas(), makePlaced().slice(0, 1), unnamed);
  const at = 'led to https://acme.vikha.local/?person=dev-1';
  assert.deepEqual(
    steps.filter((step) => step.startsWith('led')),
    [`${at}&signIn=The+person+cancelled&signInWhy=cancelled#/portfolio`, `${at}&signIn=Google+said+no#/portfolio`],
  );
});

/** What the page at this address did over all these workspaces, and over the first alone, an invitation waiting. */
async function openedOver(rows: WorkspaceRow[], at: Parameters<typeof makeAsides>[2]): Promise<unknown[]> {
  const { asides, picked, steps } = makeAsides([], [makeWaitingInvitation()], at);
  const isAside: boolean[] = [];
  for (const some of [rows, rows.slice(0, 1)]) isAside.push(await asides.choose(makeDanas(), some, null));
  return [isAside, picked, steps];
}

void test('AC1: at a workspace’s own address the plan opens where it is, whatever else is theirs', async () => {
  assert.deepEqual(await openedOver(makePlaced(), { hostname: 'acme.vikha.local' }), [[false, false], [], []]);
});

void test('AC2: at the copy’s own address several workspaces are listed though one was opened last, and the one picked opens on the page asked for', async () => {
  const { asides, picked, steps } = makeAsides([], [], VIEW);
  const isShown = await asides.choose(makeDanas(), makePlaced(), null);
  const before = [...steps];
  await picked[0]?.onPick?.('ws-2', makePress());
  assert.deepEqual(
    [isShown, picked[0]?.workspaces?.length, before, steps.slice(1)],
    [true, 2, ['read invitations'], ['open ws-2', `go ${LUMEN}/?person=dev-1#/portfolio`]],
  );
});

void test('AC2: an invitation that waits keeps the one workspace open last from being opened there', async () => {
  const { asides, picked, steps } = makeAsides([], [makeWaitingInvitation()]);
  const isShown = await asides.choose(makeDanas(), makePlaced().slice(0, 1), null);
  assert.deepEqual([isShown, picked[0]?.invitations?.length, steps], [true, 1, ['read invitations']]);
});

void test('AC2: the first visit to a workspace just joined is at its own address, of however many', async () => {
  const seen: unknown[] = [];
  for (const hostname of ['vikha.local', 'acme.vikha.local']) {
    const { asides, joined, steps } = makeAsides(makePlaced(), [], { hostname, search: '?new=person' });
    await asides.join(makeSignedInPerson());
    seen.push([joined.length, steps]);
  }
  const led = [0, ['led to https://acme.vikha.local/?new=person']];
  assert.deepEqual(seen, [led, [1, []]]);
});

void test('AC3: the last step of a first workspace opens its own address', async () => {
  const { asides, made, steps } = makeAsides([]);
  await asides.wait(makeInNone());
  await made[0]?.onFinish(makeNewWorkspace({ address: 'lumen' }));
  assert.equal(steps.at(-1), `go ${LUMEN}`);
});

void test('AC4: where the copy gives no addresses the workspace opened last opens there, as before', async () => {
  assert.deepEqual(await openedOver(makeTwoWorkspaceRows(), VIEW), [[false, false], [], []]);
});

void test('the exception: workspaces that cannot be read are reported, and the plan opens at the copy’s own address', async () => {
  const heard = reporter();
  const rows = await readWorkspaces(fakeWorkspaceSource(new Error('HTTP 502')).source, heard);
  const { asides, picked, steps } = makeAsides([], [makeWaitingInvitation()], VIEW);
  const isAside = await asides.choose(makeDanas(), rows, null);
  assert.deepEqual(
    [isAside, picked, steps, heard.reports],
    [false, [], [], [['HTTP 502', { action: 'read the workspaces' }]]],
  );
});

void test('the exception: under an old lone session, whose workspaces come with no address, the plan opens there', async () => {
  const lone = makePlaced().map((row) => ({ ...row, url: null }));
  assert.deepEqual(await openedOver(lone, { ...VIEW, hostname: 'vikha.local' }), [[false, false], [], []]);
});

void test('a page that leads by itself leaves «Back» nothing to lead on from; where the person chose to go, it does', () => {
  const steps: string[] = [];
  const { go, lead } = waysOn(makeAddress(steps, { pathname: '/', search: '' }));
  go('/chosen');
  lead('/led');
  assert.deepEqual(steps, ['go /chosen', 'led to /led']);
});
