// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Links between tasks kept in Vikha: made, taken away and put back in a task's window or with the save of its form, what
 * the server is asked each time, what the page then holds, and in what order the saves go.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import type { OwnTasksStore } from '../../../src/application/ownTasks.ts';
import type { WindowLinkChange } from '../../../src/application/taskLinks.ts';
import { LinkRefusedError } from '../../../src/application/taskRefusals.ts';
import { openDesignSystem } from '../../designSystem.ts';
import type { FakeOwnTasks } from '../../fakeOwnTasks.ts';
import { makeOwnTask } from '../../ownTasks.ts';
import { ShopPage } from '../../shopPage.ts';
import { makeLink } from '../../taskLinks.ts';

const design = await openDesignSystem();

/** «Checkout begins after the end of Refunds», as the window asks for it. */
const WAITS = { kind: 'startAfterEnd', from: 'AC-1', to: 'AC-4' };

/** The same said in the form of Checkout itself. */
const SELF_WAITS = { ...WAITS, from: 'self' };

/** What is done to a link, with no reason unless one is given. */
const act = (action: WindowLinkChange['action'], comment = ''): WindowLinkChange => ({ action, comment });

/** The shop open with Checkout, Refunds and Banner. */
function openShop(store?: (server: FakeOwnTasks) => Partial<OwnTasksStore>): ShopPage {
  const others = [makeOwnTask({ key: 'AC-4', title: 'Refunds' }), makeOwnTask({ key: 'AC-5', title: 'Banner' })];
  return new ShopPage(design, { items: [makeOwnTask(), ...others], work: USUAL_WORK, ...(store && { store }) });
}

/** How many lines the history of each of the three tasks has on the page. */
const linesOn = (page: ShopPage): number[] => ['AC-1', 'AC-4', 'AC-5'].map((key) => page.task(key).history.length);

void test('a link made in the window is asked for by its kind and its two tasks, with why, and stands on the page', async () => {
  const page = openShop();
  const saved = await page.link({ ...WAITS, id: null }, act('link.add', ' agreed '));
  assert.deepEqual(page.server.asked, [{ link: WAITS, comment: 'agreed' }]);
  assert.deepEqual(saved.link, makeLink());
  assert.deepEqual([page.links(), linesOn(page)], [['link-1 AC-1 startAfterEnd AC-4'], [1, 1, 0]]);
});

void test('a link is taken away and put back by its own id, each time a line more in both tasks', async () => {
  const page = openShop();
  const { link } = await page.link(WAITS, act('link.add'));
  await page.link(link, act('link.remove', 'not needed'));
  assert.deepEqual([page.links(), linesOn(page)], [[], [2, 2, 0]]);
  await page.link(link, act('link.restore'));
  assert.deepEqual([page.links(), linesOn(page)], [['link-1 AC-1 startAfterEnd AC-4'], [3, 3, 0]]);
  assert.deepEqual(page.server.asked.slice(1), [
    { action: 'link.remove', comment: 'not needed' },
    { action: 'link.restore', comment: null },
  ]);
});

void test('a link with no id to take it away by is refused as gone, and nothing is asked', async () => {
  const page = openShop();
  const refused = await page.link(WAITS, act('link.remove')).catch((error: unknown) => error);
  assert.deepEqual(refused, new LinkRefusedError('gone', 'This link is no longer here'));
  assert.deepEqual(page.server.asked, []);
});

void test('a second link of two tasks is refused with the one they have', async () => {
  const page = openShop();
  await page.link(WAITS, act('link.add'));
  const refused = await page.link({ ...WAITS, kind: 'related' }, act('link.add')).catch((error: unknown) => error);
  assert.ok(refused instanceof LinkRefusedError);
  assert.deepEqual([refused.name, refused.kind, refused.link], ['LinkRefusedError', 'twice', makeLink()]);
  assert.deepEqual([page.links().length, 'keys' in refused, 'of' in refused], [1, false, false]);
});

void test('the links of a form go beside its fields, and the task it is linked to gets its line', async () => {
  const page = openShop();
  const links = { add: [SELF_WAITS], remove: [] };
  await page.edit('AC-1', { title: 'Pay', edits: links });
  const asked = { was: { title: 'Checkout' }, task: { title: 'Pay' }, comment: null, links };
  assert.deepEqual(page.server.asked, [asked]);
  assert.deepEqual([page.links(), linesOn(page)], [['link-1 AC-1 startAfterEnd AC-4'], [2, 1, 0]]);
});

void test('a form where the links alone changed is sent with no field, and one that changes none says nothing of them', async () => {
  const page = openShop();
  await page.edit('AC-1', { edits: { add: [SELF_WAITS], remove: [] } });
  await page.edit('AC-1', { edits: { add: [], remove: ['link-1'] }, why: 'not needed' });
  await page.edit('AC-1', { edits: { add: [], remove: [] } });
  const untouched = { was: {}, task: {} };
  assert.deepEqual(page.server.asked, [
    { ...untouched, comment: null, links: { add: [SELF_WAITS], remove: [] } },
    { ...untouched, comment: 'not needed', links: { add: [], remove: ['link-1'] } },
  ]);
  assert.deepEqual([page.links(), linesOn(page)], [[], [2, 2, 0]]);
});

void test('a task is made with its links in one save, and the page shows the link by the key it was given', async () => {
  const page = openShop();
  const links = { add: [SELF_WAITS], remove: [] };
  const { key } = await page.make({ project: 'shop' }, { title: 'Receipts', edits: links });
  const [asked] = page.server.asked;
  assert.deepEqual(asked && 'links' in asked && asked.links, links);
  assert.deepEqual([page.links(), linesOn(page)], [[`link-1 ${key} startAfterEnd AC-4`], [0, 1, 0]]);
});

void test('a task changed after a link was made on it is changed over the version with the link’s line', async () => {
  const page = openShop();
  const form = page.open('AC-4');
  await page.link(WAITS, act('link.add'));
  await page.edit('AC-4', { title: 'Returns' });
  await page.edit('AC-4', { due: '2026-12-11' }, form);
  assert.deepEqual(page.server.asked.slice(1), [
    { was: { title: 'Refunds' }, task: { title: 'Returns' }, comment: null },
    { was: { due: null }, task: { due: '2026-12-11' }, comment: null },
  ]);
});

/** How the page comes to link Refunds to Checkout: in its window, and with the save of a form. */
const LINKING: readonly [string, (page: ShopPage) => Promise<unknown>][] = [
  ['in its window', (page) => page.link(WAITS, act('link.add'))],
  ['with a form', (page) => page.edit('AC-1', { edits: { add: [SELF_WAITS], remove: [] } })],
];

for (const [how, link] of LINKING) {
  void test(`what a colleague changed in a task linked ${how} comes with the link, and is not sent back as one’s own`, async () => {
    const page = openShop();
    page.server.colleague('AC-4', { title: 'Credits' });
    await link(page);
    await page.edit('AC-4', { due: '2026-12-11' });
    assert.deepEqual(page.server.asked.slice(1), [{ was: { due: null }, task: { due: '2026-12-11' }, comment: null }]);
    assert.equal(page.task('AC-4').title, 'Credits');
  });
}

void test('a form saved again with nothing changed tells nothing more of the links it made before', async () => {
  const page = openShop();
  const made = await page.edit('AC-1', { edits: { add: [SELF_WAITS], remove: [] } });
  const again = await page.edit('AC-1', {});
  assert.deepEqual(['linked' in made, 'linked' in again, page.server.asked.length], [true, false, 1]);
});

/** A server whose links and new tasks are answered one at a time, when they are let go, and what it was asked, in order. */
function heldServer(): {
  readonly order: string[];
  readonly release: (() => void)[];
  readonly store: (server: FakeOwnTasks) => Partial<OwnTasksStore>;
} {
  const [order, release] = [new Array<string>(), new Array<() => void>()];
  const held = <T>(told: string, answer: () => Promise<T>): Promise<T> => {
    order.push(told);
    return new Promise((resolve) => {
      release.push(() => {
        resolve(answer());
      });
    });
  };
  return {
    order,
    release,
    store: (server) => ({
      addLink: (asked) => held(`${String(asked.link.from)} ${String(asked.link.to)}`, () => server.addLink(asked)),
      add: (asked) => held('new', () => server.add(asked)),
      change: (key, asked) => {
        order.push(key);
        return server.change(key, asked);
      },
    }),
  };
}

/** Until all that can go on by itself has. */
const settled = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

void test('a save of either task of a link waits for the link’s answer, and one of a third task does not', async () => {
  const { order, release, store } = heldServer();
  const page = openShop(store);
  const saves = [
    page.link(WAITS, act('link.add')),
    ...['AC-4', 'AC-1', 'AC-5'].map((key) => page.edit(key, { title: 'Later' })),
  ];
  await settled();
  assert.deepEqual([...order].sort(), ['AC-1 AC-4', 'AC-5']);
  release[0]?.();
  await Promise.all(saves);
  assert.deepEqual(order.slice(2).sort(), ['AC-1', 'AC-4']);
});

void test('two links between the same tasks, each named from its own side, and a task linked to itself never wait for good', async () => {
  const page = openShop();
  const back = { kind: 'related', from: 'AC-4', to: 'AC-1' };
  const answers = await Promise.allSettled([
    page.link(WAITS, act('link.add')),
    page.link(back, act('link.add')),
    page.link({ ...back, to: 'AC-4' }, act('link.add')),
  ]);
  assert.deepEqual(
    answers.map(({ status }) => status),
    ['fulfilled', 'rejected', 'fulfilled'],
  );
});

/** What the page may be saving as its plan is read anew. */
const SAVES: readonly [string, (page: ShopPage) => Promise<unknown>][] = [
  ['a link is saved', (page) => page.link(WAITS, act('link.add'))],
  ['a task is made', (page) => page.make({ project: 'shop' }, { title: 'Receipts' })],
];

for (const [when, save] of SAVES) {
  void test(`a plan read before ${when} is known to be older, and one asked for meanwhile waits for the answer`, async () => {
    const { release, store } = heldServer();
    const page = openShop(store);
    const isBefore = await page.keeper.settled();
    const saving = save(page);
    const [isOld, asking] = [isBefore(), page.keeper.settled()];
    await settled();
    release[0]?.();
    await saving;
    const isMeanwhile = await asking;
    assert.deepEqual([isOld, isMeanwhile(), isBefore()], [true, false, true]);
  });
}
