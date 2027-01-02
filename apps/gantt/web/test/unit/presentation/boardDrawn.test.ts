// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The board of the projects in the vendored GanttApp itself, given nothing but the save of a task kept in Vikha: what
 * the board may do, what of it reaches the server, and what a refusal says.
 *
 * @remarks
 * The board is not drawn, for its layout asks more of a browser than a test has: what GanttApp hands it is used as its
 * card and its quick add would use it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import { TaskRefusedError } from '../../../src/application/taskRefusals.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { openDrawnShop } from '../../drawnShop.ts';
import { makeOwnTask, makeTaskAsked } from '../../ownTasks.ts';

/** What GanttApp hands its board. */
type BoardProps = Parameters<Window['Vikha']['TasksView']>[0];

const design = await openDesignSystem();
/** What GanttApp gave the board it drew last. */
let given: BoardProps | null = null;

/** Takes the board's place on the page, keeping what it is given. */
function standIn(props: BoardProps): null {
  given = props;
  return null;
}

/** What the page's notes said, each as it was drawn: with no clock of the design's a note goes at once. */
const notes: string[] = [];

/** React as the bundle uses it, but for the board, whose stand-in is drawn, and the notes, which are written down. */
function createElement(
  type: { readonly name?: string },
  props: { readonly toast?: { readonly text: string } | null } | null,
  ...inside: readonly unknown[]
): unknown {
  if (type.name === 'Toast' && props?.toast) notes.push(props.toast.text);
  return Reflect.apply(React.createElement, null, [type.name === 'TasksView' ? standIn : type, props, ...inside]);
}
Object.assign(globalThis, { React: { ...React, createElement } });

/** The board of the shop with «Checkout» on it. */
async function openBoard() {
  const shop = await openDrawnShop(design, 'tasks', [makeOwnTask()]);
  assert.ok(given?.onQuickAdd && given.onItemMove, 'the board takes no task');
  const { onQuickAdd, onItemMove, quickGoes } = given;
  const add = (title: string): Promise<void> =>
    shop.page.settled(() => {
      onQuickAdd({ title, status: 'progress', project: 'shop' });
      return Promise.resolve();
    });
  return { ...shop, add, onItemMove, quickGoes };
}

void test('#28: the save of a task alone gives the board «New task» and a quick add in the shop’s lane', async () => {
  const { page, quickGoes } = await openBoard();
  assert.equal(quickGoes?.({ title: '', status: 'progress', project: 'shop' }), true);
  await page.press('New task');
  assert.match(page.words(), /The tasks of Shop are kept in Vikha\./u);
  await page.leave();
});

void test('#28: a task added in a column goes to the server with no reason, and the page says the key it was given', async () => {
  const { page, server, add } = await openBoard();
  await add('Basket');
  const task = makeTaskAsked({ title: 'Basket', state: 'progress' });
  assert.deepEqual(server.asked, [{ task, comment: null }]);
  assert.ok(notes.includes('Created AC-42: Basket'), notes.join());
  await page.leave();
});

void test('#28: a task added there and refused is said in the page’s words for its kind, not the server’s', async () => {
  const { page, server, add } = await openBoard();
  server.add = () => Promise.reject(new TaskRefusedError('kind', 'status', 'Raw words'));
  await add('Basket');
  assert.match(page.words(), /Not saved: Tasks of this type do not go through this status/u);
  assert.doesNotMatch(page.words(), /Raw words/u);
  await page.leave();
});

void test('#28: a card carried to another column changes its status alone, and one refused goes back where it was', async () => {
  const { page, server, onItemMove } = await openBoard();
  await page.settled(() => Promise.resolve(onItemMove('AC-1', { column: 'progress' })));
  assert.deepEqual(server.asked, [{ was: { state: 'todo' }, task: { state: 'progress' }, comment: null }]);
  assert.equal(given?.data.byKey['AC-1']?.state, 'progress');
  server.change = () => Promise.reject(new TaskRefusedError('state', 'gone', 'Raw words'));
  await page.settled(() => assert.rejects(Promise.resolve(onItemMove('AC-1', { column: 'done' }))));
  assert.equal(given.data.byKey['AC-1'].state, 'progress');
  await page.leave();
});
