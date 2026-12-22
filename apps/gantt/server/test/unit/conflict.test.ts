// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two people saving the same record: a save sent on an older version is refused with what changed since, never kept
 * over the other person's change.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ConflictError, settingsUnchanged, unchangedSince } from '../../src/domain/conflict.ts';
import { makeLogEntry } from '../factories.ts';

/** A log of two changes, the second by pm-1 at 15:10. */
function makeLog() {
  return [
    makeLogEntry('receipt.add'),
    makeLogEntry('receipt.edit', { by: 'pm-1', at: '2026-12-03T15:10', summary: 'Fixed the rate' }),
  ];
}

test('a save on the version it was opened on goes through', () => {
  assert.doesNotThrow(() => {
    unchangedSince(makeLog(), 2, 'payment');
  });
});

test('a save on an older version is refused naming each change made since, who made it and when', () => {
  assert.throws(
    () => {
      unchangedSince(makeLog(), 1, 'payment');
    },
    {
      name: 'ConflictError',
      message:
        'This payment changed since you opened it: 2026-12-03T15:10 pm-1 - Fixed the rate. Reload the page and enter your change again.',
    },
  );
});

test('every change since is named, oldest first', () => {
  assert.throws(
    () => {
      unchangedSince(makeLog(), 0, 'payment');
    },
    {
      message:
        'This payment changed since you opened it: 2026-12-03T14:05 dev-1 - Received; 2026-12-03T15:10 pm-1 - Fixed the rate. Reload the page and enter your change again.',
    },
  );
});

test('a change of the payment itself is named by who and when alone: its words may name a project not everyone sees', () => {
  const moved = makeLogEntry('payment.edit', { summary: 'Payment changed: project Acme → Lumen Works' });
  assert.throws(
    () => {
      unchangedSince([moved], 0, 'payment');
    },
    {
      message:
        'This payment changed since you opened it: 2026-12-03T14:05 dev-1. Reload the page and enter your change again.',
    },
  );
});

test('a version ahead of the log is refused too, as no version the record had', () => {
  assert.throws(
    () => {
      unchangedSince(makeLog(), 3, 'payment');
    },
    { message: 'This payment changed since you opened it. Reload the page and enter your change again.' },
  );
});

test('the error is a ConflictError, apart from a refused change', () => {
  const error = new ConflictError('changed');
  assert.deepEqual([error instanceof Error, error.name], [true, 'ConflictError']);
});

test('settings saved on the version they were read at go through, and the first save on none', () => {
  assert.doesNotThrow(() => {
    settingsUnchanged({ settings: { blockedLimit: 3 }, version: 4 }, 4, { blockedLimit: 5 });
    settingsUnchanged(null, null, { blockedLimit: 5 });
  });
});

test('settings saved on an older version are refused naming the fields that now differ', () => {
  const kept = { settings: { blockedLimit: 3, horizonWeeks: 6, hiddenProjects: ['a'] }, version: 5 };
  assert.throws(
    () => {
      settingsUnchanged(kept, 4, { blockedLimit: 5, horizonWeeks: 6, hiddenProjects: ['a', 'b'], weekends: 'hide' });
    },
    {
      name: 'ConflictError',
      message:
        'The settings changed since this page read them; these differ now: blockedLimit, hiddenProjects, weekends. Reload the page and set yours again.',
    },
  );
});

test('settings first saved by someone else after this page read none are refused', () => {
  assert.throws(
    () => {
      settingsUnchanged({ settings: { blockedLimit: 3 }, version: 1 }, null, { blockedLimit: 3 });
    },
    { message: 'The settings changed since this page read them. Reload the page and set yours again.' },
  );
});

test('a version given for settings nobody has saved is refused', () => {
  assert.throws(
    () => {
      settingsUnchanged(null, 2, { blockedLimit: 3 });
    },
    { message: 'The settings changed since this page read them. Reload the page and set yours again.' },
  );
});

test('the fields that differ are named in alphabetical order, whichever came first', () => {
  assert.throws(
    () => {
      settingsUnchanged({ settings: { theme: 'dark', lang: 'en' }, version: 2 }, 1, {});
    },
    {
      message: /these differ now: lang, theme\./u,
    },
  );
});
