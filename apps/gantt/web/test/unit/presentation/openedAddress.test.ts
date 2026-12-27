// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task asked for in the page's address by a key it had before is named there by its key of today once the plan is in;
 * every other address is GanttApp's own to keep (`addressDrawn.test.ts`).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { atItsAddress, type AddressBar } from '../../../src/presentation/openedAddress.ts';
import { makeAddress } from '../../drawing.ts';
import { makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';

/** A page's draw at this address, which draws nothing but tells where the bar stood at each draw. */
function drawnAt(at: AddressBar): { readonly draw: ReturnType<typeof atItsAddress<null>>; readonly seen: string[] } {
  const seen: string[] = [];
  const draw = atItsAddress<null>(at, () => {
    seen.push(at.location.hash);
  });
  return { draw, seen };
}

for (const address of ['', '#/portfolio', '#/portfolio?item=prj%3Aharbor', '#/tasks?item=AC-1&zoom=%20']) {
  void test(`an address that names no task by a key it had before is left as it is: «${address}»`, () => {
    const { at, told } = makeAddress(address);
    const { draw, seen } = drawnAt(at);
    draw('loading', null);
    draw(makeRenamedPlan('OLD-7'), null);
    assert.deepEqual([seen, told], [[address, address], []]);
  });
}

void test('a page whose plan could not be read keeps the address it was opened at', () => {
  const { at, told } = makeAddress('#/tasks?item=OLD-9');
  drawnAt(at).draw({ plan: null, strip: '', state: 'error', code: null }, null);
  assert.deepEqual([at.location.hash, told], ['#/tasks?item=OLD-9', []]);
});

/** The plan in, with «Checkout» kept by these keys before, and one more task. */
function makeRenamedPlan(...formerKeys: string[]): ReturnType<typeof makeOpenedShop> {
  const task = { ...makeOwnTask(), formerKeys };
  return makeOpenedShop([task, makeOwnTask({ key: 'AC-2' })], USUAL_WORK);
}

void test('AC7: a task asked for by a key it had before is opened by its key of today', () => {
  const { at, told } = makeAddress('#/project?project=shop&item=OLD-9&page=1');
  const { draw, seen } = drawnAt(at);
  draw('loading', null);
  draw(makeRenamedPlan('OLD-7', 'OLD-9'), null);
  const today = '#/project?project=shop&item=AC-1&page=1';
  assert.deepEqual([seen, told], [['#/project?project=shop&item=OLD-9&page=1', today], [`popstate at ${today}`]]);
});

void test('AC7: a link pressed later by a former key leads there too, and any other address stays as it is', () => {
  const { at, go } = makeAddress('#/portfolio');
  const { draw } = drawnAt(at);
  draw(makeRenamedPlan('OLD-7', 'OLD-9'), null);
  draw('loading', null);
  const seen = ['#/tasks?item=OLD-7', '#/tasks?item=AC-2&zoom=%20', '#/tasks?item=GONE-1&zoom=%20', '#/tasks'].map(
    (to) => {
      go(to);
      return at.location.hash;
    },
  );
  const same = ['#/tasks?item=AC-2&zoom=%20', '#/tasks?item=GONE-1&zoom=%20', '#/tasks'];
  assert.deepEqual(seen, ['#/tasks?item=AC-1', ...same]);
});

void test('AC7: a key a task has today is that task’s, though another had it before', () => {
  const { at } = makeAddress('#/tasks?item=AC-2');
  const { draw } = drawnAt(at);
  draw('loading', null);
  draw(makeRenamedPlan('AC-2'), null);
  assert.equal(at.location.hash, '#/tasks?item=AC-2');
});
