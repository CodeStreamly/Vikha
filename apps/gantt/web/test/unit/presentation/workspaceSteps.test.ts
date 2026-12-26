// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a workspace step by step (#386): the design system's WorkspaceSteps mounted with the steps there are, the
 * address asked about and the workspace made at the server, and the way back to where the person was.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NewWorkspace, WorkspaceStepsProps } from '../../../../design-system/index.d.ts';
import type { SignedInPerson } from '../../../src/application/session.ts';
import { AddressTakenError, type WorkspaceRow } from '../../../src/application/workspaces.ts';
import { isMakingWorkspace, mountSteps, stepsAddress } from '../../../src/presentation/workspaceSteps.ts';
import { keptProps, LOOKS, makeSeen, mountedWith, type Look, type Seen } from '../../mounting.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeWorkspaceSource, makeSignedInPerson, makeWorkspaceRow } from '../../signingIn.ts';

/** Lumen Works as the steps hand it over, started empty; `over` changes some of it. */
function makeFinished(over: Partial<NewWorkspace> = {}): NewWorkspace {
  return { name: 'Lumen Works', address: 'lumen-works', person: null, start: 'empty', ...over };
}

/** The steps opened by Nadia over a view of people, the server answering with `refusal` (null: done, or free). */
function makeSteps(
  refusal: Error | null = null,
  setup: { look?: Look; hasRoot?: boolean; rows?: WorkspaceRow[]; account?: Partial<SignedInPerson> } = {},
) {
  const seen: Seen<WorkspaceStepsProps> = makeSeen();
  const [{ source, steps }, heard] = [fakeWorkspaceSource([], refusal), reporter()];
  const window = {
    ...mountedWith(seen, { WorkspaceSteps: keptProps('WorkspaceSteps', seen.props) }, setup),
    location: { host: 'vikha.local', hash: '#view=people', assign: (url: string) => void steps.push(`to ${url}`) },
  };
  const person = makeSignedInPerson({ name: 'Nadia', email: null, ...setup.account });
  mountSteps(window, { person, rows: setup.rows ?? null, source, reporter: heard });
  return { seen, steps, reports: heard.reports, props: seen.props[0] };
}

void test('AC1: making a workspace starts with the company, its address ending as the copy is opened', () => {
  const { seen, props } = makeSteps();
  assert.deepEqual([props?.steps?.[0], props?.ending, seen.rendered.length], ['company', '.vikha.local', 1]);
});

void test('#385: opened at a workspace’s own address, a new one’s ends as the addresses the copy gives, not after that workspace', () => {
  const rows = [makeWorkspaceRow({ expired: true }), makeWorkspaceRow({ url: 'https://acme.vikha.example' })];
  const [given, none] = [makeSteps(null, { rows }), makeSteps(null, { rows: [makeWorkspaceRow()] })];
  assert.deepEqual([given.props?.ending, none.props?.ending], ['.vikha.example', '.vikha.local']);
});

void test('AC2: an address typed is asked of the server, which says whether it is free', async () => {
  const { props, steps } = makeSteps();
  const said = [await props?.onCheckAddress?.('lumen-works'), await props?.onCheckAddress?.('acme')];
  assert.deepEqual(
    [said, steps],
    [
      [{ ok: true }, { ok: false }],
      ['ask lumen-works', 'ask acme'],
    ],
  );
});

void test('AC3: one who entered by name is not asked for it again, and no step invites anybody', () => {
  const { props } = makeSteps();
  assert.deepEqual(
    [props?.steps, props?.person, props !== undefined && 'team' in props],
    [['company', 'start'], { name: 'Nadia', picture: null }, false],
  );
});

void test('#764 AC5: one with an account is not asked how they are seen: the workspace is made with its name and photo', async () => {
  const account = { email: makeEmail('nadia'), picture: 'https://photos.example/nadia.png' };
  const { props, steps } = makeSteps(null, { account });
  await props?.onFinish(makeFinished());
  assert.deepEqual(
    [props?.steps, steps],
    [
      ['company', 'start'],
      ['add Lumen Works at lumen-works, empty, seen as Nadia with account', 'to /'],
    ],
  );
});

void test('#764 AC5: an account that gives no name is asked for one, and the workspace is made as they answer', async () => {
  const email = makeEmail('nadia');
  const { props, steps } = makeSteps(null, { account: { email, name: email } });
  await props?.onFinish(makeFinished({ person: { name: 'Nadia Berg', picture: null } }));
  assert.deepEqual(
    [props?.steps, props?.person, steps[0]],
    [
      ['company', 'you', 'start'],
      { name: email, picture: null },
      'add Lumen Works at lumen-works, empty, seen as Nadia Berg with account',
    ],
  );
});

void test('#764 AC5: an account’s address in place of its name is no name, in whatever case either is written', () => {
  const [small, capital] = [makeEmail('nadia'), makeEmail('nadia').toUpperCase()];
  const accounts = [
    { email: small, name: capital },
    { email: capital, name: small },
  ];
  assert.deepEqual(
    accounts.map((account) => makeSteps(null, { account }).props?.steps?.includes('you')),
    [true, true],
  );
});

void test('AC4: leaving before the last step goes back to the view the person was at, and makes nothing', () => {
  const { steps, props } = makeSteps();
  props?.onCancel?.();
  assert.deepEqual(steps, ['to /#view=people']);
});

void test('AC5: «Start from the example» makes the workspace with the example at the address chosen, then opens it', async () => {
  const { steps, props } = makeSteps();
  await props?.onFinish(makeFinished({ start: 'example' }));
  assert.deepEqual(steps, ['add Lumen Works at lumen-works, example', 'to /']);
});

void test('AC6: «Start empty» makes the workspace empty at the address chosen, then opens it', async () => {
  const { steps, props } = makeSteps();
  await props?.onFinish(makeFinished());
  assert.deepEqual(steps, ['add Lumen Works at lumen-works, empty', 'to /']);
});

void test('AC2: an address taken meanwhile rejects naming the address, for the steps to go back to it, and the page stays', async () => {
  const { steps, reports, props } = makeSteps(new AddressTakenError('Choose another'));
  await assert.rejects(Promise.resolve(props?.onFinish(makeFinished())), {
    message: 'Choose another',
    field: 'address',
  });
  assert.deepEqual([steps, reports], [['add Lumen Works at lumen-works, empty'], []]);
});

void test('the steps have an address of their own, which keeps the view the person comes back to', () => {
  assert.deepEqual(
    [stepsAddress('#view=people'), stepsAddress(''), ['?new=workspace', '?new=task', ''].map(isMakingWorkspace)],
    ['/?new=workspace#view=people', '/?new=workspace', [true, false, false]],
  );
});

for (const [look, theme] of LOOKS) {
  void test(`the steps speak ${look.lang} in the ${theme} theme when the viewer's settings say ${look.theme}`, () => {
    const { seen } = makeSteps(null, { look });
    assert.deepEqual(
      [seen.attributes, Reflect.get(seen.provided[0] ?? {}, 'value')],
      [[`lang=${look.lang}`, `data-theme=${theme}`], { lang: look.lang }],
    );
  });
}

void test('a page without #root is refused', () => {
  assert.throws(() => makeSteps(null, { hasRoot: false }), /The page has no #root/u);
});
