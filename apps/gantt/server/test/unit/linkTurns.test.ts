// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The links one save makes, takes away and puts back: what is kept of each, and the lines of both histories. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { signedBy } from '../../src/domain/signingChanges.ts';
import { makeKeptLink, makeLinkLine, makeLinksWritten, makeTurns } from '../links.ts';
import { makeHeldTasks, makeOwnTask, makeTaskSaver, NOW } from '../ownTasks.ts';

/** The third task said to be related to this one. */
const makeEnds = (to = 'ACME-2'): Parameters<ReturnType<typeof makeTurns>['make']>[0] => ({
  ...{ kind: 'related', from: 'ACME-3', to },
});

/** Two tasks of «Harbor», the second called by another key before, with a link there and one taken away. */
const makeLinked = (): ReturnType<typeof makeHeldTasks> => ({
  ...makeHeldTasks([makeOwnTask('ACME-2', {}, { formerKeys: ['OLD-2'] }), makeOwnTask('ACME-3')]),
  links: [makeKeptLink({ id: 'link-8', kind: 'related', by: 'dev-1' })],
  linkGone: (id) => (id === 'link-9' ? makeKeptLink({ id, by: 'dev-1' }) : undefined),
});

test('AC1: a link made is kept with who made it and when, and is told in the history of both for the reason said', () => {
  const held = makeHeldTasks([makeOwnTask('ACME-2', { kind: 'bug', project: 'pier' }), makeOwnTask('ACME-3')]);
  const turns = makeTurns(held, makeTaskSaver(), ' Same people ');
  const told = { kind: 'related', comment: 'Same people' };
  assert.deepEqual(turns.make(makeEnds()), makeKeptLink({ kind: 'related' }));
  assert.deepEqual(turns.written(), {
    ...{ about: 'ACME-3', tasks: [] },
    lines: [
      { key: 'ACME-3', change: makeLinkLine({ ...told, stood: { type: 'bug', project: 'pier' } }) },
      { key: 'ACME-2', change: makeLinkLine({ ...told, side: 'to', to: 'ACME-3' }) },
    ],
    links: makeLinksWritten({ made: [makeKeptLink({ kind: 'related' })] }),
  });
});

test('a link names both tasks by the keys they have now', () => {
  const turns = makeTurns({ ...makeLinked(), links: [] });
  assert.deepEqual(turns.make(makeEnds('OLD-2')), makeKeptLink({ kind: 'related' }));
});

test('AC1: a link taken away is told so in both histories, and one gone already stays gone with no line', () => {
  const turns = makeTurns(makeLinked());
  assert.deepEqual(turns.take('link-9'), makeKeptLink({ id: 'link-9', by: 'dev-1' }));
  assert.equal(turns.written().links, undefined);
  turns.take('link-8');
  const { lines, links } = turns.written();
  assert.deepEqual(links, makeLinksWritten({ removed: [{ id: 'link-8', by: 'pm-1', at: NOW }] }));
  const told = { link: 'link-8', kind: 'related', to: null };
  assert.deepEqual(lines, [
    { key: 'ACME-3', change: makeLinkLine({ ...told, from: 'ACME-2' }) },
    { key: 'ACME-2', change: makeLinkLine({ ...told, side: 'to', from: 'ACME-3' }) },
  ]);
});

test('AC1: a link is put back under its own id as it was made, told in both histories, and one that is there stays', () => {
  const turns = makeTurns({ ...makeLinked(), links: [] });
  assert.deepEqual(turns.putBack('link-9'), makeKeptLink({ id: 'link-9', by: 'dev-1' }));
  const { lines, links } = turns.written();
  assert.deepEqual(links, makeLinksWritten({ back: ['link-9'] }));
  assert.deepEqual(
    lines.map(({ key, change: { from, to } }) => [key, from, to]),
    [
      ['ACME-3', null, 'ACME-2'],
      ['ACME-2', null, 'ACME-3'],
    ],
  );
  const other = makeKeptLink({ id: 'link-7', to: 'ACME-9' });
  const there = makeTurns({ ...makeLinked(), links: [other, ...makeLinked().links] });
  assert.deepEqual(there.putBack('link-8').id, 'link-8');
  assert.equal(there.written().links, undefined);
});

test('AC6: each link is judged by those the same save made and took away before it', () => {
  const turns = makeTurns(makeLinked());
  turns.take('link-8');
  turns.make(makeEnds());
  assert.throws(() => turns.make(makeEnds()), { kind: 'twice' });
  turns.make({ ...makeEnds(), kind: 'startAfterEnd' });
  assert.throws(() => turns.make({ kind: 'endAfterEnd', from: 'ACME-2', to: 'ACME-3' }), { kind: 'twice' });
  assert.deepEqual(
    turns.written().links?.made.map(({ id, kind }) => [id, kind]),
    [
      ['link-1', 'related'],
      ['link-2', 'startAfterEnd'],
    ],
  );
});

test('a link taken away twice in one save has one line in each history', () => {
  const turns = makeTurns(makeLinked());
  turns.take('link-8');
  turns.take('link-8');
  assert.equal(turns.written().lines.length, 2);
});

test('the lines and the links of an agent’s change say so, one put back stays as it was made, and a person’s are left', () => {
  const links = makeLinksWritten({
    made: [makeKeptLink()],
    removed: [{ id: 'link-2', by: 'pm-1', at: NOW }],
    back: ['link-3'],
  });
  const written = { about: 'ACME-3', tasks: [], lines: [{ key: 'ACME-3', change: makeLinkLine() }], links };
  assert.deepEqual(signedBy(written, 'Claude'), {
    ...written,
    lines: [{ key: 'ACME-3', change: makeLinkLine({ agent: 'Claude' }) }],
    links: makeLinksWritten({
      made: [makeKeptLink({ agent: 'Claude' })],
      removed: [{ id: 'link-2', by: 'pm-1', at: NOW, agent: 'Claude' }],
      back: ['link-3'],
    }),
  });
  assert.equal(signedBy(written, undefined), written);
  const untouched = { about: 'ACME-3', tasks: [], lines: [] };
  assert.deepEqual(signedBy(untouched, 'Claude'), untouched);
});
