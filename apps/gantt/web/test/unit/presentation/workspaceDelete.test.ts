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
import { keptProps, LOOKS, makeSeen, mountedWith, type Look, type Seen } from '../../mounting.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** Dana, Acme's owner, on its delete page. */
const DANA: Deleting = { person: makeSignedInPerson(), workspace: { id: 'ws-1', name: 'Acme' }, role: 'owner' };

/** What the page did for `shown` (null: a person not let in), the delete failing with `refusal`; how the window is set up. */
interface Opening {
  readonly shown?: Deleting | null;
  readonly refusal?: Error;
  readonly look?: Look;
  readonly hasRoot?: boolean;
  readonly context?: unknown;
}

/** The page's window and dependencies, every call written to `seen`, and the mount itself. */
function makePage({ shown = DANA, refusal, context, ...setup }: Opening = {}) {
  const seen: Seen<DeletePageProps> = makeSeen();
  const drawn = mountedWith(seen, { WorkspaceDeletePage: keptProps('WorkspaceDeletePage', seen.props) }, setup);
  const window: DeleteHost =
    context === undefined ? drawn : { ...drawn, Vikha: { ...drawn.Vikha, GanttI18nContext: context } };
  const open = (): Promise<Deleting | null> => {
    seen.asked.push('open');
    return Promise.resolve(shown);
  };
  const remove: DeletePageProps['onDelete'] = ({ name }) => {
    seen.asked.push(`remove ${name}`);
    return refusal === undefined ? Promise.resolve({ ok: true }) : Promise.reject(refusal);
  };
  return { seen, mounted: mountDelete({ window, open, remove }) };
}

void test('a person let in gets the page drawn once, told who they are, their role and the workspace it deletes', async () => {
  const { seen, mounted } = makePage();
  await mounted;
  const [page] = seen.props;
  assert.deepEqual(
    [seen.asked, seen.rendered.length, page?.person, page?.role, page?.workspace],
    [['open'], 1, { name: 'Dana Reyes', email: 'dana@acme.example' }, 'owner', { id: 'ws-1', name: 'Acme' }],
  );
});

void test('the delete is done by the workspace’s name, and a refusal is the form’s to say', async () => {
  const [done, refused] = [makePage(), makePage({ refusal: new Error('Only the owner may') })];
  await Promise.all([done.mounted, refused.mounted]);
  const acme = DANA.workspace;
  assert.deepEqual(await done.seen.props[0]?.onDelete(acme), { ok: true });
  await assert.rejects(refused.seen.props[0]?.onDelete(acme) ?? Promise.resolve(), /Only the owner may/u);
  assert.deepEqual(done.seen.asked, ['open', 'remove Acme']);
});

void test('the page speaks the viewer’s language in their theme', async () => {
  const drawn = LOOKS.map(([look]) => makePage({ look }));
  await Promise.all(drawn.map((page) => page.mounted));
  assert.deepEqual(
    drawn.map(({ seen }) => seen.attributes),
    LOOKS.map(([{ lang }, theme]) => [`lang=${lang}`, `data-theme=${theme}`]),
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
