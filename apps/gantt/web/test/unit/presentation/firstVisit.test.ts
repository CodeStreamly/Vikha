// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The first visit to a workspace joined (#393): the name and photo asked, filled in from the sign-in, then the workspace. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JoinPageProps } from '../../../../design-system/index.d.ts';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import type { SignedInPerson } from '../../../src/application/session.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { FIRST_VISIT, isFirstVisit, mountFirstVisit } from '../../../src/presentation/firstVisit.ts';
import { reporter } from '../../fixtures.ts';
import { keptProps, makeSeen, mountedWith } from '../../mounting.ts';
import { makeSignedInPerson, makeTwoWorkspaceRows } from '../../signingIn.ts';

/** The account's photo. */
const ACCOUNT = 'https://photos.example/dana.png';

/** Dana's first visit to Acme, the server answering what she says with `refusal` (null: kept). */
function makeVisit(
  refusal: Error | null = null,
  setup: { person?: Partial<SignedInPerson>; rows?: WorkspaceRow[] | null } = {},
) {
  const [seen, steps, heard] = [makeSeen<JoinPageProps>(), [] as string[], reporter()];
  const window = {
    ...mountedWith(seen, { JoinPage: keptProps('JoinPage', seen.props) }),
    location: { assign: (url: string) => void steps.push(`to ${url}`) },
  };
  const keep = (person: string | null, change: object): Promise<void> => {
    steps.push(`keep ${person ?? 'nobody'} ${JSON.stringify(change)}`);
    return refusal === null ? Promise.resolve() : Promise.reject(refusal);
  };
  const person = makeSignedInPerson({ member: 'dev-1', picture: ACCOUNT, ...setup.person });
  const rows = setup.rows === undefined ? makeTwoWorkspaceRows() : setup.rows;
  mountFirstVisit(window, { person, rows, store: { keep }, reporter: heard });
  return { props: seen.props[0], steps, reports: heard.reports };
}

void test('AC1: who joined is asked for their name in the workspace open, filled in from their sign-in with its photo', () => {
  const { props, steps } = makeVisit();
  assert.deepEqual(
    [props?.workspace, props?.person, steps],
    [{ name: 'Acme' }, { name: 'Dana Reyes', picture: ACCOUNT }, []],
  );
});

void test('AC1: what they said is kept as theirs, then the workspace opens', async () => {
  const { props, steps } = makeVisit();
  await props?.onJoin({ name: 'Dana Rivers', picture: ACCOUNT });
  assert.deepEqual(steps, ['keep dev-1 {"name":"Dana Rivers","picture":"account"}', 'to /']);
});

void test('AC1: one the plan does not name yet is kept too, for the day it does', async () => {
  const { props, steps } = makeVisit(null, { person: { member: null, picture: null } });
  await props?.onJoin({ name: 'Dana', picture: null });
  assert.equal(steps[0], 'keep nobody {"name":"Dana","picture":"account"}');
});

void test('AC3: a refusal rejects with its reason for the page to say, reported only when it is no answer of the server', async () => {
  const [refused, down] = [makeVisit(new RequestRefusedError('a PNG')), makeVisit(new Error('offline'))];
  const face = { name: 'Dana', picture: null };
  await assert.rejects(Promise.resolve(refused.props?.onJoin(face)), { message: 'a PNG' });
  await assert.rejects(Promise.resolve(down.props?.onJoin(face)), { message: 'offline' });
  assert.deepEqual(
    [refused.steps.length, refused.reports, down.reports],
    [1, [], [['offline', { action: 'keep the name and photo of who joined' }]]],
  );
});

void test('with no workspace known to be open the copy opens instead', () => {
  const none = makeTwoWorkspaceRows().map((row) => ({ ...row, current: false }));
  const visits = [makeVisit(null, { rows: null }), makeVisit(null, { rows: none })];
  assert.deepEqual(
    visits.map(({ props, steps }) => [props, steps]),
    [
      [undefined, ['to /']],
      [undefined, ['to /']],
    ],
  );
});

void test('the first visit has an address of its own', () => {
  assert.deepEqual([FIRST_VISIT.slice(1), '?new=workspace', ''].map(isFirstVisit), [true, false, false]);
});
