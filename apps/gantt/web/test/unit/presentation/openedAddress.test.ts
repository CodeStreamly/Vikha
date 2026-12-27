// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page opened at the address of a record: the record waits for the plan, then opens, unless the person has gone
 * elsewhere meanwhile.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { atItsAddress, type AddressBar } from '../../../src/presentation/openedAddress.ts';
import { makeAddress, makeOpened } from '../../drawing.ts';
import { makeOpenedShop, makeOwnTask } from '../../ownTasks.ts';

/** A page drawn at this address, and where the bar stood at each draw. */
function drawnAt(at: AddressBar): { readonly draw: ReturnType<typeof atItsAddress<null>>; readonly seen: string[] } {
  const seen: string[] = [];
  const draw = atItsAddress<null>(at, () => {
    seen.push(at.location.hash);
  });
  return { draw, seen };
}

/** Where a page opened at this address waits for its plan, which then comes. */
function waitedAt(at: AddressBar): string {
  const { draw } = drawnAt(at);
  draw('loading', null);
  const waiting = at.location.hash;
  draw(makeOpened(), null);
  return waiting;
}

void test('a record in the address waits for the plan, and is told to the page once the plan is in', () => {
  const { at, told } = makeAddress('#/portfolio?item=prj%3Aharbor');
  const { draw, seen } = drawnAt(at);
  draw('loading', null);
  const before = [...told];
  draw(makeOpened(), null);
  assert.deepEqual(
    [seen, before, told],
    [['#/portfolio', '#/portfolio?item=prj%3Aharbor'], [], ['popstate at #/portfolio?item=prj%3Aharbor']],
  );
});

void test('a record opened as a page waits with its page, and the rest of the address stays', () => {
  const { at } = makeAddress('#/tasks?item=AC-5&page=1&person=dev-1&zoom=week');
  const waiting = waitedAt(at);
  assert.deepEqual(
    [waiting, at.location.hash],
    ['#/tasks?person=dev-1&zoom=week', '#/tasks?item=AC-5&page=1&person=dev-1&zoom=week'],
  );
});

void test('a page drawn again while the plan loads, or once it is in, keeps what it was opened at', () => {
  const { at, told } = makeAddress('#/payments?item=PL-5');
  const { draw } = drawnAt(at);
  draw('loading', null);
  draw('loading', null);
  const waiting = at.location.hash;
  draw(makeOpened(), null);
  at.history.replaceState(null, '', '#/payments');
  draw(makeOpened(), null);
  assert.deepEqual([waiting, at.location.hash, told.length], ['#/payments', '#/payments', 1]);
});

void test('a person who went elsewhere while the plan loaded stays there', () => {
  const { at, told } = makeAddress('#/portfolio?item=prj%3Aharbor');
  const { draw } = drawnAt(at);
  draw('loading', null);
  at.history.replaceState(null, '', '#/people');
  draw(makeOpened(), null);
  assert.deepEqual([at.location.hash, told], ['#/people', []]);
});

for (const address of ['', '#/portfolio', '#/payments?fp=a,b', '#/portfolio?page=1']) {
  void test(`an address with no record is left as it is: «${address}»`, () => {
    const { at, told } = makeAddress(address);
    const waiting = waitedAt(at);
    assert.deepEqual([waiting, at.location.hash, told], [address, address, []]);
  });
}

/** The plan in, with «Checkout» kept by these keys before, and one more task. */
function makeRenamedPlan(...formerKeys: string[]): ReturnType<typeof makeOpenedShop> {
  const task = { ...makeOwnTask(), formerKeys };
  return makeOpenedShop([task, makeOwnTask({ key: 'AC-2' })], USUAL_WORK);
}

void test('AC7: a task asked for by a key it had before is opened by its key of today', () => {
  const { at, told } = makeAddress('#/project?project=shop&item=OLD-9&page=1');
  const { draw } = drawnAt(at);
  draw('loading', null);
  draw(makeRenamedPlan('OLD-7', 'OLD-9'), null);
  assert.deepEqual(
    [at.location.hash, told],
    ['#/project?project=shop&item=AC-1&page=1', ['popstate at #/project?project=shop&item=AC-1&page=1']],
  );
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
