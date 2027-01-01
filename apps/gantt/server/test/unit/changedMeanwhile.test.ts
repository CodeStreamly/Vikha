// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A status or a type somebody changed or removed while a person's window was open: refused with it as it is now. */
import assert from 'node:assert/strict';
import { USUAL_WORK, workWith, type WorkAsked } from '@vikha/domain';
import { test } from 'vitest';
import { workChanged } from '../../src/domain/changingWork.ts';
import { EntryChangedError } from '../../src/domain/conflict.ts';
import { makeStatusEdited, makeStatusRemoved, makeTypeRemoved, makeWorkStatus, makeWorkType } from '../work.ts';

/** «Testing» as it is held. */
const HELD = makeWorkStatus();

/** The usual lists with it. */
const LISTS = workWith(USUAL_WORK, { list: 'statuses', entry: HELD });

/** What is there now, that the change is refused with. */
function nowOf(asked: WorkAsked): unknown {
  try {
    workChanged(LISTS, asked, 'new-1');
  } catch (error: unknown) {
    return error instanceof EntryChangedError ? error.now : error;
  }
  return assert.fail('it was not refused');
}

test('#821 AC6: a change of an entry somebody changed or removed meanwhile is answered with it as it is now', () => {
  const stale: WorkAsked[] = [
    makeStatusEdited({ ...HELD, name: 'Before' }, { name: 'QA' }),
    makeStatusRemoved({ ...HELD, means: 'waiting' }),
    makeStatusRemoved({ ...HELD, id: 'gone' }),
    makeTypeRemoved(makeWorkType({ id: 'gone' })),
  ];
  assert.deepEqual(stale.map(nowOf), [HELD, HELD, null, null]);
});
