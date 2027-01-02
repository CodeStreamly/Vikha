// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a save is answered with in short: a status by the workspace's own name for it, and every link it touched. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedTold } from '../../src/interface/agentTaskAnswers.ts';
import { makeFindable } from '../finding.ts';
import { makeKeptLink } from '../links.ts';

test('AC1: a status the workspace calls otherwise is told by both words, though its id is still the first', () => {
  const item = makeFindable('HARB-1', { status: 'Done', state: 'done', statusName: 'Finished' });
  assert.deepEqual(changedTold({ item, fields: [] }).short, {
    task: { key: 'HARB-1', title: 'Checkout', status: 'Done', statusName: 'Finished', changed: {} },
  });
});

test('AC1: a save that makes one link and takes another away tells of both', () => {
  const made = makeKeptLink({ from: 'HARB-1', to: 'HARB-2' });
  const told = changedTold({
    item: makeFindable('HARB-1'),
    fields: [],
    linked: { made: [made], removed: ['link-9'], moved: [] },
  });
  assert.deepEqual(told.short, {
    task: { key: 'HARB-1', title: 'Checkout', status: 'To Do', changed: {} },
    linked: { made: [{ id: made.id, link: 'HARB-1 waits for the end of HARB-2' }], removed: ['link-9'] },
  });
});
