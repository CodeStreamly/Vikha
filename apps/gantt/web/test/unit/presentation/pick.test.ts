// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The list of a person's workspaces after they sign in (#388): what SignIn is given to draw, and where a pick, an
 * invitation accepted, a new workspace and another account lead.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps } from '../../../../design-system/index.d.ts';
import { PICK_PAGE } from '../../../src/application/signInPage.ts';
import type { WaitingInvitation } from '../../../src/application/waitingInvitations.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { isPicking, mountPick } from '../../../src/presentation/pick.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeWaiting, makeWaitingInvitation } from '../../inviting.ts';
import {
  fakeEnter,
  keptProps,
  LOOKS,
  LOOKS_SET,
  makeAddress,
  makeSeen,
  mountedWith,
  type Look,
} from '../../mounting.ts';
import { makeIcon } from '../../settingUp.ts';
import {
  fakeWorkspaceSource,
  makePress,
  makeRanOutRow,
  makeTwoWorkspaceRows,
  makeWorkspaceRow,
} from '../../signingIn.ts';

/**
 * How the list is opened: whose, the copy's ways in and names, the server's refusal, the address workspaces open at.
 */
interface Opening {
  readonly whose?: Partial<Parameters<typeof mountPick>[1]['whose']>;
  readonly invitations?: readonly WaitingInvitation[];
  readonly ways?: readonly string[];
  readonly names?: readonly string[];
  readonly refusal?: Error;
  readonly url?: string;
  readonly search?: string;
  readonly look?: Look;
}

/** The server that opens a workspace and accepts an invitation as this opening says, keeping both in the same steps. */
function makeServer({ refusal, url }: Opening) {
  const { source, steps } = fakeWorkspaceSource([], refusal, url);
  const { source: invited } = fakeWaiting({ ...(refusal && { refusal }), ...(url && { url }) }, steps);
  return { source, invited, steps };
}

/** The list opened over these rows by Dana, on the internet unless the ways say otherwise; what it drew and did. */
async function makeList(rows: readonly WorkspaceRow[] | null, opening: Opening = {}) {
  const { invitations = [], ways = ['google'], names = [], search = '?pick=workspace', look } = opening;
  const [{ steps, ...server }, seen, heard] = [makeServer(opening), makeSeen<SignInProps>(), reporter()];
  const window = {
    ...mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, look === undefined ? {} : { look }),
    ...makeAddress(steps, { pathname: '/', search }),
  };
  const enter = fakeEnter(steps);
  const whose = { name: 'Dana Reyes', email: makeEmail('dana'), canAdd: true, ...opening.whose };
  await mountPick(window, { whose, session: { ways, names }, rows, invitations, ...server, reporter: heard, enter });
  return { seen, steps, reports: heard.reports, props: seen.props.at(-1), last: () => seen.props.at(-1) };
}

/** Two workspaces of Dana's account, none open. */
function makeUnopened(): WorkspaceRow[] {
  return [makeWorkspaceRow({ current: false }), makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works', current: false })];
}

void test('AC1: each workspace is under its account with its icon, name, address, members and last day', async () => {
  const shown = { logo: makeIcon(), url: 'https://acme.vikha.local', members: 4, lastIn: '2026-12-05' };
  const rows = [makeWorkspaceRow({ ...shown, current: false }), makeRanOutRow({ id: 'ws-3' })];
  const { props } = await makeList(rows);
  assert.deepEqual(
    [props?.workspaces, props?.account],
    [
      [
        { id: 'ws-1', name: 'Acme', email: rows[0]?.email, role: 'owner', ...shown },
        { id: 'ws-3', name: 'Acme', email: rows[1]?.email, logo: null, expired: true },
      ],
      { name: 'Dana Reyes', email: 'dana@acme.example' },
    ],
  );
});

void test('AC2: a workspace picked is opened at the server, then at its own address', async () => {
  const { props, steps } = await makeList(makeUnopened(), { url: 'https://lumen.vikha.local' });
  await props?.onPick?.('ws-2', makePress());
  assert.deepEqual(steps, ['open ws-2', 'go https://lumen.vikha.local']);
});

void test('AC2: where workspaces have no address the page opens from its start once one is picked', async () => {
  const { props, steps } = await makeList(makeUnopened());
  await props?.onPick?.('ws-2', makePress());
  assert.deepEqual(steps, ['open ws-2', 'go /']);
});

void test('AC2: a pick the server refuses is handed back with its reason, for the list to say above', async () => {
  const { props, steps, reports } = await makeList(makeUnopened(), { refusal: new Error('Enter first') });
  await assert.rejects(Promise.resolve(props?.onPick?.('ws-2', makePress())), /^Error: Enter first$/u);
  assert.deepEqual([steps, reports.length], [['open ws-2'], 1]);
});

void test('AC4: an account in no workspace is named, and offered its own workspace and another account', async () => {
  const { props, steps } = await makeList([], { whose: { canAdd: true } });
  props?.onOther?.();
  props?.onNew?.();
  assert.deepEqual(
    [props?.workspaces, props?.account?.email, steps],
    [[], 'dana@acme.example', ['go /auth/start/google', 'go /?new=workspace']],
  );
});

void test('AC4: an account that may make no workspace here is not offered one, another account still', async () => {
  const { props } = await makeList([], { whose: { canAdd: false } });
  assert.deepEqual([props?.onNew, typeof props?.onOther], [undefined, 'function']);
});

void test('AC3: each invitation stands apart from the workspaces, with its icon, sender and address', async () => {
  const invitations = [makeWaitingInvitation({ logo: makeIcon() }), makeWaitingInvitation({ email: makeEmail('pm') })];
  const { props } = await makeList(makeUnopened(), { invitations });
  const listed = props?.invitations ?? [];
  assert.deepEqual(
    [props?.workspaces?.length, listed.map(({ id: _id, ...shown }) => shown), new Set(listed.map(({ id }) => id)).size],
    [
      2,
      [
        { name: 'Acme', logo: makeIcon(), by: 'Dana', email: 'omar@acme.example' },
        { name: 'Acme', by: 'Dana', email: 'pm@acme.example' },
      ],
      2,
    ],
  );
});

void test('AC3: an invitation accepted opens the first visit at the workspace’s own address', async () => {
  const invitations = [makeWaitingInvitation({ email: makeEmail() }), makeWaitingInvitation()];
  const { props, steps } = await makeList([], { invitations, url: 'https://acme.vikha.local' });
  await props?.onAccept?.(props.invitations?.[1]?.id ?? '', makePress());
  assert.deepEqual(steps, ['accept ws-1 for omar@acme.example', 'go https://acme.vikha.local/?new=person']);
});

void test('AC3: an accept the server refuses is handed back with its reason, for the list to say above', async () => {
  const opening = { invitations: [makeWaitingInvitation()], refusal: new Error('This invitation ran out') };
  const { props, steps, reports } = await makeList([], opening);
  const accepted = Promise.resolve(props?.onAccept?.(props.invitations?.[0]?.id ?? '', makePress()));
  await assert.rejects(accepted, /^Error: This invitation ran out$/u);
  assert.deepEqual([steps, reports.length], [['accept ws-1 for omar@acme.example'], 1]);
});

void test('AC3: the one workspace a person has is listed, not opened, beside an invitation that waits', async () => {
  const { props, steps } = await makeList(makeUnopened().slice(0, 1), { invitations: [makeWaitingInvitation()] });
  assert.deepEqual([props?.workspaces?.length, props?.invitations?.length, steps], [1, 1, []]);
});

void test('AC3: several workspaces are listed, none opened, beside as many invitations as the others', async () => {
  const { props, steps } = await makeList(makeUnopened(), { invitations: [makeWaitingInvitation()] });
  assert.deepEqual([props?.workspaces?.length, props?.invitations?.length, steps], [2, 1, []]);
});

void test('AC5: «Create a workspace» opens the steps of making one, and makes nothing itself', async () => {
  const { props, steps } = await makeList(makeUnopened());
  props?.onNew?.();
  assert.deepEqual(steps, ['go /?new=workspace']);
});

void test('AC6: on one’s own machine each name stands with its workspaces, no account’s address told', async () => {
  const rows = [makeWorkspaceRow({ email: null, person: 'Ola', current: false }), makeTwoWorkspaceRows()[1]];
  const named = rows.flatMap((row) => row ?? []);
  const { props } = await makeList(named, { whose: { name: 'Ola', email: null }, ways: ['name'] });
  assert.deepEqual(
    [props?.workspaces?.map(({ person, email }) => [person, email]), props?.account],
    [
      [
        ['Ola', null],
        ['Dana', null],
      ],
      { name: 'Ola' },
    ],
  );
});

void test('AC1: a workspace whose sign-in ran out leads to signing in with it again, and opens nothing', async () => {
  const { props, steps } = await makeList([...makeUnopened(), makeRanOutRow({ id: 'ws-3' })]);
  await props?.onPick?.('ws-3', makePress());
  assert.deepEqual(steps, ['go /auth/start/google']);
});

void test('AC6: a name that no longer holds leads to entering by name, where the copy has no sign-in', async () => {
  const lost = makeRanOutRow({ id: 'ws-3', email: null, person: 'Ola' });
  const { props, steps, last } = await makeList([...makeUnopened(), lost], { ways: ['name'] });
  await props?.onPick?.('ws-3', makePress());
  assert.deepEqual([steps, last()?.ways?.map(({ id }) => id)], [['rewrite /'], ['name']]);
});

void test('AC4: on one’s own machine «Use another account» is the first visit, the start once in', async () => {
  const { props, steps, last } = await makeList(makeUnopened(), { ways: ['google', 'name'] });
  props?.onOther?.();
  const ways = last()?.ways ?? [];
  for (const way of ways)
    await (way.id === 'name' ? way.onEnter({ name: 'Omar' }, makePress()) : way.onStart(makePress()));
  assert.deepEqual(
    [ways.map(({ id }) => id), last()?.workspaces, steps],
    [['name', 'google'], undefined, ['rewrite /', 'enter Omar', 'reload', 'go /auth/start/google']],
  );
});

void test('AC4: on one’s own machine «Use another account» lists the names kept, each to enter by', async () => {
  const { props, steps, last } = await makeList(makeUnopened(), { ways: ['google', 'name'], names: ['Ola', 'Omar'] });
  props?.onOther?.();
  const [byName, google] = last()?.ways ?? [];
  assert.ok(byName?.id === 'name');
  await byName.onEnter({ id: 'Omar', name: 'Omar' }, makePress());
  assert.deepEqual(
    [byName.names?.map(({ name }) => name), google?.id, steps],
    [['Ola', 'Omar'], 'google', ['rewrite /', 'enter Omar', 'reload']],
  );
});

void test('AC2: the one workspace a person has opens at once, with no list to pick from', async () => {
  const { seen, steps } = await makeList(makeUnopened().slice(0, 1), { url: 'https://acme.vikha.local' });
  assert.deepEqual([seen.props, steps], [[], ['open ws-1', 'go https://acme.vikha.local']]);
});

void test('the one workspace that does not open, or whose sign-in ran out, is listed to pick', async () => {
  const refused = await makeList(makeUnopened().slice(0, 1), { refusal: new Error('Enter first') });
  const ranOut = await makeList([makeRanOutRow()]);
  assert.deepEqual(
    [refused, ranOut].map(({ props, steps }) => [props?.workspaces?.length, steps]),
    [
      [1, ['open ws-1']],
      [1, []],
    ],
  );
});

void test('workspaces that could not be read leave the start to say what is wrong', async () => {
  const { seen, steps } = await makeList(null);
  assert.deepEqual([seen.props, steps], [[], ['go /']]);
});

void test('the reason another account’s sign-in was refused leaves the address with the list drawn', async () => {
  const { props, steps } = await makeList(makeUnopened(), { search: '?pick=workspace&signIn=Cancelled' });
  assert.deepEqual([props?.workspaces?.length, steps], [2, ['rewrite /?pick=workspace']]);
});

/** Why another account's sign-in came to nothing: cancelled, ran out, or an account in no workspace of the copy. */
const REFUSALS = [
  'Cancelled',
  'The sign-in expired; start it again',
  `${makeEmail('lena')} may not sign in to this copy; ask its owner to add you`,
];

void test('#469: the list is told why another account’s sign-in came to nothing, beside its workspaces and account', async () => {
  const drawn: unknown[] = [];
  for (const why of REFUSALS) {
    const search = `?pick=workspace&${new URLSearchParams({ signIn: why }).toString()}`;
    const { props } = await makeList(makeUnopened(), { search });
    drawn.push([props?.error, props?.workspaces?.length, props?.account?.name]);
  }
  assert.deepEqual(drawn, [
    ['Cancelled', 2, 'Dana Reyes'],
    ['The sign-in expired; start it again', 2, 'Dana Reyes'],
    ['lena@acme.example may not sign in to this copy; ask its owner to add you', 2, 'Dana Reyes'],
  ]);
});

void test('#469: with nothing refused the list is told no reason, and a pick after a refusal leads on with none', async () => {
  const [quiet, refused] = [
    await makeList(makeUnopened()),
    await makeList(makeUnopened(), { search: '?pick=workspace&signIn=Cancelled' }),
  ];
  await refused.props?.onPick?.('ws-2', makePress());
  assert.deepEqual(
    [quiet.props?.error, refused.steps, refused.seen.props.length],
    [null, ['rewrite /?pick=workspace', 'open ws-2', 'go /'], 1],
  );
});

void test('the list has an address of its own', () => {
  assert.deepEqual([PICK_PAGE.slice(1), '?pick=team', '?new=workspace', ''].map(isPicking), [
    true,
    false,
    false,
    false,
  ]);
});

void test('the list is drawn in the viewer’s language and theme', async () => {
  const drawn = await Promise.all(LOOKS.map(([look]) => makeList(makeUnopened(), { look })));
  assert.deepEqual(
    drawn.map(({ seen }) => seen.attributes),
    LOOKS_SET,
  );
});
