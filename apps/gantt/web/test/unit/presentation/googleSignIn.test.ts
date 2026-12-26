// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in with Google as GanttApp is handed it (#430): to whom, how it stands, and what each act does at
 * the server.
 *
 * @remarks
 * What the settings page writes for each is the design's; here is what it is written from. The last test draws that page.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CopySignIn } from '@vikha/domain';
import type { GoogleSignIn } from '../../../../design-system/index.d.ts';
import { SignInRefusedError } from '../../../src/application/copySignIn.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { openGoogleSignIn } from '../../../src/presentation/googleSignIn.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import {
  AT,
  FakeCopySignIn,
  makeCopySignIn,
  makeFailedBeside,
  makeInUse,
  makeNoneShown,
  makeSaved,
  makeSigningIn,
} from '../../copySignIn.ts';
import { handed, opened } from '../../signInOpened.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { makeEmail, plan, reporter } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

const design = await openDesignSystem();

/** What GanttApp is handed of this sign-in, without its acts. */
async function shownOf(kept: CopySignIn): Promise<object> {
  const { onSave: _save, onTest: _test, onCancel: _cancel, onRemove: _remove, ...shown } = handed(await opened(kept));
  return shown;
}

void test('AC1: it is handed to one the server answers and to nobody it does not, whose page says nothing of it', async () => {
  const [may, mayNot] = [await opened(makeCopySignIn()), await opened(null)];
  assert.deepEqual([Object.keys(may.here.props()), mayNot.here.props(), mayNot.reports], [['googleSignIn'], {}, []]);
});

void test('AC1: a sign-in the server did not give is reported and handed to nobody', async () => {
  const [server, reports] = [new FakeCopySignIn(makeInUse()), reporter()];
  server.refusal = new Error('HTTP 502');
  const here = openGoogleSignIn(server, { reporter: reports, go: () => undefined, redraw: () => undefined });
  await here.opened;
  assert.deepEqual([here.props(), reports.reports], [{}, [['HTTP 502', { action: 'read the sign-in of the copy' }]]]);
});

void test('AC2: the redirect address handed is the copy’s own, the one the server registers, client or none', async () => {
  const redirect = 'https://vikha.acme.example/auth/back';
  const [none, saved] = [await opened(makeCopySignIn({ redirect })), await opened(makeSaved({ redirect }))];
  assert.deepEqual([handed(none).redirect, handed(saved).redirect], [redirect, redirect]);
});

void test('AC3: who may sign in is one of the two choices, each kept at the server as the one it is', async () => {
  const page = await opened(makeSaved());
  await handed(page).onSave({ clientId: 'client-2', audience: 'workspace', secret: 'client-secret-2' });
  await handed(page).onSave({ clientId: 'client-2', audience: 'any' });
  assert.deepEqual(page.server.saved, [
    { clientId: 'client-2', secret: 'client-secret-2', audience: 'company' },
    { clientId: 'client-2', secret: null, audience: 'anyone' },
  ]);
  const audiences = [handed(await opened(makeInUse())).audience, handed(page).audience];
  assert.deepEqual(audiences, ['workspace', 'any']);
});

void test('AC4: with no client, and with one saved and not tested, it stands so', async () => {
  assert.deepEqual(await shownOf(makeCopySignIn()), makeNoneShown());
  assert.deepEqual(await shownOf(makeSaved()), {
    ...{ ...makeNoneShown(), state: 'saved', clientId: 'client-2', audience: 'any' },
    set: { by: 'Omar Reed', at: AT },
  });
});

void test('AC4: in use, it says who passed the test, their company and when, and no other client beside it', async () => {
  const { state, tested, inUse } = handed(await opened(makeInUse()));
  const dana = { name: 'Dana Reyes', email: makeEmail('dana'), domain: 'acme.example', at: AT };
  assert.deepEqual([state, tested, inUse], ['on', dana, null]);
});

void test('AC4: failed beside the one in use, it says how, in Google’s words and when, and which one people sign in with', async () => {
  const failure = { kind: 'wrongSecret', reason: 'The OAuth client was not found.', at: AT } as const;
  const { state, clientId, failed, inUse } = handed(await opened(makeFailedBeside({ failure })));
  assert.deepEqual(
    [state, clientId, failed, inUse],
    [
      ...['failed', 'client-2', { kind: 'wrongSecret', why: 'The OAuth client was not found.', at: AT }],
      { clientId: 'client-1', audience: 'workspace', same: false, unreadable: false },
    ],
  );
});

void test('AC4: saved beside the one in use and not tested yet, it says which one people sign in with', async () => {
  const { state, clientId, inUse } = handed(await opened(makeSaved({ inUse: makeInUse().inUse })));
  assert.deepEqual(
    [state, clientId, inUse],
    ['saved', 'client-2', { clientId: 'client-1', audience: 'workspace', same: false, unreadable: false }],
  );
});

void test('#430, #751: beside a client on trial it says whether that is the one in use tried again, and whether its secret opens', async () => {
  const [again, closed] = [makeSigningIn({ isOnTrial: true }), makeSigningIn({ isUnreadable: true })];
  const shown: unknown[] = [];
  for (const inUse of [again, closed]) {
    const beside = handed(await opened(makeFailedBeside({ inUse }))).inUse;
    shown.push([beside?.same, beside?.unreadable]);
  }
  assert.deepEqual(shown, [
    [true, false],
    [false, true],
  ]);
});

void test('#430: an act on a client another took the place of is not done: it is refused as changed, and that one is shown', async () => {
  const client = { clientId: 'client-3', audience: 'any', secret: 'client-secret-3' } as const;
  const acts = [
    (signIn: GoogleSignIn) => signIn.onSave(client),
    (signIn: GoogleSignIn) => signIn.onCancel(),
    (signIn: GoogleSignIn) => signIn.onRemove(),
  ];
  const seen: unknown[] = [];
  for (const act of acts) {
    const page = await opened(makeFailedBeside());
    page.server.kept = makeInUse();
    const refusal: unknown = await Promise.resolve(act(handed(page))).catch((error: unknown) => error);
    const said = refusal instanceof SignInRefusedError ? [refusal.kind, String(refusal)] : refusal;
    seen.push([said, page.server.calls, handed(page).state, page.steps, page.reports]);
  }
  const why = 'What is saved here changed meanwhile, so nothing was done: look at it, then try again';
  const refused = [['changed', `SignInRefusedError: ${why}`], ['read', 'read'], 'on', ['redraw'], []];
  assert.deepEqual(seen, [refused, refused, refused]);
});

void test('#430: an act no longer this person’s is refused as not allowed and not done, the client still shown', async () => {
  const page = await opened(makeInUse());
  page.server.kept = null;
  await assert.rejects(Promise.resolve(handed(page).onRemove()), { kind: 'notAllowed' });
  assert.deepEqual([page.server.calls, handed(page).state], [['read', 'read'], 'on']);
});

void test('AC4: a client whose secret no longer opens says so, with none beside it', async () => {
  const { state, inUse } = handed(await opened(makeInUse({ state: 'unreadable' })));
  assert.deepEqual([state, inUse], ['unreadable', null]);
});

void test('AC4: a save answers how the client stands, refused by Google too, and the page is drawn with it', async () => {
  const page = await opened(makeCopySignIn());
  const { onSave } = handed(page);
  page.server.after = makeFailedBeside();
  const answer = await onSave({ clientId: 'client-2', audience: 'any', secret: 'client-secret-2' });
  assert.deepEqual(
    [answer.state, answer.failed, handed(page).state, page.steps],
    ['failed', { kind: 'cancelled', why: '', at: AT }, 'failed', ['redraw']],
  );
});

void test('AC4: a save the server refuses rejects with its reason, unreported; a failure is reported; neither changes the page', async () => {
  const page = await opened(makeSaved());
  const { onSave } = handed(page);
  const client = { clientId: 'client-3', audience: 'any' } as const;
  page.server.actRefusal = new RequestRefusedError('Enter the secret of this client');
  await assert.rejects(onSave(client), /Enter the secret of this client/u);
  page.server.actRefusal = new Error('HTTP 502');
  await assert.rejects(onSave(client), /HTTP 502/u);
  assert.deepEqual(
    [page.reports, handed(page).clientId],
    [[['HTTP 502', { action: 'save the sign-in of the copy' }]], 'client-2'],
  );
});

void test('AC4: whose account the test links is said as the server says it: the owner’s, or nobody’s', async () => {
  const [byName, byAccount] = [await opened(makeSaved()), await opened(makeSaved({ willLinkOwner: false }))];
  assert.deepEqual([handed(byName).becomesOwner, handed(byAccount).becomesOwner], [true, false]);
});

void test('AC5: a client left at Google with no answer stands as it did, so the page can tell that none came', async () => {
  const before = await shownOf(makeFailedBeside());
  const later = { kind: 'cancelled', reason: '', at: '2027-01-15T08:05:00Z' } as const;
  const [left, answered] = [await shownOf(makeFailedBeside()), await shownOf(makeFailedBeside({ failure: later }))];
  assert.deepEqual(left, before);
  assert.notDeepEqual(answered, before);
});

void test('AC6: the ways in that stay are the ones the server names for the whole copy', async () => {
  const ways = [
    { byName: true, company: false },
    { byName: false, company: true },
    { byName: false, company: false },
  ];
  const shown = await Promise.all(
    ways.map(async (otherWays) => handed(await opened(makeInUse({ otherWays }))).otherWays),
  );
  assert.deepEqual(shown, ways);
});

void test('AC6: cancelling drops the client on trial alone, removing takes every one, and the page is drawn after each', async () => {
  const page = await opened(makeFailedBeside());
  page.server.after = makeInUse();
  await handed(page).onCancel();
  const cancelled = handed(page).state;
  page.server.after = makeCopySignIn();
  await handed(page).onRemove();
  assert.deepEqual(
    [page.server.calls, cancelled, handed(page).state, page.steps],
    [['read', 'read', 'drop', 'read', 'remove'], 'on', 'none', ['redraw', 'redraw']],
  );
});

void test('AC6: a removal that did not happen rejects, and the client stays on the page', async () => {
  const page = await opened(makeInUse());
  page.server.actRefusal = new RequestRefusedError('Only the owner of this copy');
  await assert.rejects(Promise.resolve(handed(page).onRemove()), /Only the owner/u);
  await assert.rejects(Promise.resolve(handed(page).onCancel()), /Only the owner/u);
  assert.equal(handed(page).state, 'on');
});

void test('AC6: a cancel and a removal the server failed at are reported, each by its name', async () => {
  const page = await opened(makeFailedBeside());
  page.server.actRefusal = new Error('HTTP 502');
  await assert.rejects(Promise.resolve(handed(page).onCancel()), /HTTP 502/u);
  await assert.rejects(Promise.resolve(handed(page).onRemove()), /HTTP 502/u);
  assert.deepEqual(page.reports, [
    ['HTTP 502', { action: 'drop the sign-in on trial' }],
    ['HTTP 502', { action: 'remove the sign-in of the copy' }],
  ]);
});

void test('AC1: read again with the page, it is shown only once taken up, and is gone from one who may no longer', async () => {
  const page = await opened(makeSaved());
  page.server.kept = null;
  const take = await page.here.again();
  const before = handed(page).state;
  take();
  assert.deepEqual([before, page.here.props()], ['saved', {}]);
});

/** The settings' part with the ways to sign in, drawn by the design for the workspace's owner who is handed this. */
async function drawn(kept: CopySignIn | null): Promise<boolean[]> {
  const { window, options } = makeDrawnWindow(design, 'portfolio?setup=workspace:sso');
  const workspace = workspaceSetupProps(setupOf(makeWorkspaceView(), null), () => Promise.reject(new Error('unused')));
  const { here } = await opened(kept);
  const deps = { ...makePageDeps(window), workspace: () => workspace, copySignIn: here.props };
  mountPage(deps)({ plan: plan(), strip: '', state: 'ready' }, {});
  return options();
}

void test('AC1, AC3: the settings offer its two choices, the kept one chosen, only to one it is handed to', async () => {
  assert.deepEqual(
    [await drawn(makeSaved({ audience: 'company' })), await drawn(makeSaved()), await drawn(null)],
    [[true, false], [false, true], []],
  );
});
