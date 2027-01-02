// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The links of a task as an agent reads them: each from the task's own side, one the tracker keeps marked as its. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { linkInWords, linksRead } from '../../src/domain/linksOfTask.ts';
import { makeFindable } from '../finding.ts';
import { makeKeptLink, makeTrackedLink } from '../links.ts';

test('AC5: a link the tracker keeps is told as its, one kept in Vikha is not', () => {
  const items = [makeFindable('AC-1', { title: 'Pay' }), makeFindable('AC-2', { title: 'Cart' })];
  const kept = makeKeptLink({ kind: 'related', from: 'AC-2', to: 'AC-1' });
  assert.deepEqual(linksRead({ items, links: [makeTrackedLink('AC-1', 'AC-2'), kept] }, 'AC-1'), [
    { id: 'AC-1>AC-2', kind: 'waits for the end of', key: 'AC-2', title: 'Cart', holds: true, tracker: true },
    { id: 'link-1', kind: 'related to', key: 'AC-2', title: 'Cart' },
  ]);
});

test('AC5: a link of a kind Vikha has no more is told by the name it was kept under', () => {
  assert.equal(linkInWords(makeKeptLink({ kind: 'mirrors', from: 'AC-1', to: 'AC-2' })), 'AC-1 mirrors AC-2');
});
