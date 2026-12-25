// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete page (#266): the design system's WorkspaceDeletePage mounted into `#root` for a person who may
 * see it, told who they are, their role and the workspace, its delete handed to the use case.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Deleting } from '../../../src/application/workspaceDelete.ts';
import { mountDelete, type DeleteHost, type DeletePageProps } from '../../../src/presentation/workspaceDelete.ts';
import { makeEmail } from '../../fixtures.ts';
import { keptProps, LOOKS, LOOKS_SET, makeSeen, mountedWith, type Look, type Seen } from '../../mounting.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** Dana, Acme's owner, on its delete page. */
const DANA: Deleting = {
  person: makeSignedInPerson({ email: makeEmail('dana') }),
  workspace: { id: 'ws-1', name: 'Acme', last: false },
  role: 'owner',
};

/**
 * What the page did for `shown` (null: a person not let in), the delete failing with `refusal` or telling the workspace
 * was the copy's `last` or not; how the window is set up.
 */
interface Opening {
  readonly shown?: Deleting | null;
  readonly last?: boolean;
  readonly refusal?: Error;
  readonly look?: Look;
  readonly hasRoot?: boolean;
  readonly context?: unknown;
}

/** The page's window and dependencies, every call written to `seen`, and the mount itself. */
function makePage({ shown = DANA, last = false, refusal, context, ...setup }: Opening = {}) {
  const seen: Seen<DeletePageProps> = makeSeen();
  const drawn = mountedWith(seen, { WorkspaceDeletePage: keptProps('WorkspaceDeletePage', seen.props) }, setup);
  const window: DeleteHost =
    context === undefined ? drawn : { ...drawn, Vikha: { ...drawn.Vikha, GanttI18nContext: context } };
  const open = (): Promise<Deleting | null> => {
    seen.asked.push('open');
    return Promise.resolve(shown);
  };
  const remove: Parameters<typeof mountDelete>[0]['remove'] = ({ name }) => {
    seen.asked.push(`remove ${name}`);
    return refusal === undefined ? Promise.resolve({ ok: true, last }) : Promise.reject(refusal);
  };
  return { seen, mounted: mountDelete({ window, open, remove }) };
}

void test('a person let in gets the page drawn once, told who they are, their role and the workspace it deletes', async () => {
  const { seen, mounted } = makePage();
  await mounted;
  const [page] = seen.props;
  assert.deepEqual(
    [seen.asked, seen.rendered.length, page?.person, page?.role, page?.workspace],
    [
      ['open'],
      1,
      { name: 'Dana Reyes', email: 'dana@acme.example' },
      'owner',
      { id: 'ws-1', name: 'Acme', last: false },
    ],
  );
});

void test('#464: the page is told the workspace is the copy’s last one when it is', async () => {
  const { seen, mounted } = makePage({ shown: { ...DANA, workspace: { ...DANA.workspace, last: true } } });
  await mounted;
  assert.equal(seen.props[0]?.workspace?.last, true);
});

void test('the delete is done by the workspace’s name, and a refusal is the form’s to say, nothing drawn again', async () => {
  const [done, refused] = [makePage(), makePage({ refusal: new Error('Only the owner may') })];
  await Promise.all([done.mounted, refused.mounted]);
  const acme = DANA.workspace;
  assert.deepEqual(await done.seen.props[0]?.onDelete(acme), { ok: true, last: false });
  await assert.rejects(refused.seen.props[0]?.onDelete(acme) ?? Promise.resolve(), /Only the owner may/u);
  assert.deepEqual([done.seen.asked, refused.seen.rendered.length], [['open', 'remove Acme'], 1]);
});

void test('#464: once it is deleted the page is told what the server said, whatever it was told as it opened', async () => {
  const told: unknown[] = [];
  for (const isLast of [true, false]) {
    const shown = { ...DANA, workspace: { ...DANA.workspace, last: !isLast } };
    const { seen, mounted } = makePage({ shown, last: isLast });
    await mounted;
    const drawn = await seen.props[0]?.onDelete(DANA.workspace).then(() => seen.props.length);
    told.push([drawn, seen.props.map(({ workspace }) => workspace?.last), seen.props[1]?.workspace?.name]);
  }
  assert.deepEqual(told, [
    [2, [false, true], 'Acme'],
    [2, [true, false], 'Acme'],
  ]);
});

void test('the page speaks the viewer’s language in their theme', async () => {
  const drawn = LOOKS.map(([look]) => makePage({ look }));
  await Promise.all(drawn.map((page) => page.mounted));
  assert.deepEqual(
    drawn.map(({ seen }) => seen.attributes),
    LOOKS_SET,
  );
});

void test('a person not let in gets no form', async () => {
  const { seen, mounted } = makePage({ shown: null });
  await mounted;
  assert.deepEqual([seen.asked, seen.props], [['open'], []]);
});

void test('a page with no #root is refused before anyone is asked', async () => {
  const { seen, mounted } = makePage({ hasRoot: false });
  await assert.rejects(mounted, /The page has no #root/u);
  assert.deepEqual(seen.asked, []);
});

for (const context of [null, {}, 'Provider']) {
  void test(`a design system whose language context is ${JSON.stringify(context)} is refused, nothing drawn`, async () => {
    const { seen, mounted } = makePage({ context });
    await assert.rejects(mounted, /The design system has no GanttI18nContext/u);
    assert.deepEqual(seen.rendered, []);
  });
}
