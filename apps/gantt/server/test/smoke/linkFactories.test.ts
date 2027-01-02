// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The defaults of the links between tasks that the tests build on (`test/links.ts`). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { linkedNow } from '../../src/domain/linkedNow.ts';
import { linkLines } from '../../src/domain/linkLines.ts';
import { makeFreshIds, makeKeptLink, makeLinkLine, makeLinksWritten, makeTrackedLink } from '../links.ts';
import { makeChangeMade, makeHeldTasks, NOW } from '../ownTasks.ts';

test('a link is of «ACME-3» that waits for the end of «ACME-2», said by pm-1 now, unless said otherwise', () => {
  assert.deepEqual(makeKeptLink({ to: 'AC-1' }), {
    ...{ id: 'link-1', kind: 'startAfterEnd', from: 'ACME-3', to: 'AC-1' },
    ...{ by: 'pm-1', at: NOW },
  });
});

test('a link of the tracker has the id of its two keys, and nobody and no day that said it', () => {
  assert.deepEqual(makeTrackedLink('AC-2', 'AC-1'), {
    ...{ id: 'AC-2>AC-1', kind: 'startAfterEnd', from: 'AC-2', to: 'AC-1' },
    ...{ by: null, at: null, tracker: true },
  });
});

test('its line is the one the history of the task that waits gets', () => {
  const turn = { link: makeKeptLink(), isThere: true, made: makeChangeMade() };
  const [line] = linkLines(linkedNow(makeHeldTasks(), { items: [], links: [] }), turn);
  assert.deepEqual(line, { key: 'ACME-3', change: makeLinkLine({ stood: { type: 'task', project: 'harbor' } }) });
});

test('a change of links says none, and each fresh id is another', () => {
  const fresh = makeFreshIds();
  assert.deepEqual(
    [makeLinksWritten({ back: ['link-9'] }), fresh(), fresh()],
    [{ made: [], removed: [], back: ['link-9'] }, 'link-1', 'link-2'],
  );
});
