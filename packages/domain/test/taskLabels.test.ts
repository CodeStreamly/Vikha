// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The labels of the tasks kept in Vikha: what two spellings of one label are, which spelling is kept, and when a change
 * of them is none (#492).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { commonSpelling, isLabelLong, labelsInUse, labelsKept } from '../src/taskLabels.ts';

test('AC2: a label is counted in signs, without the spaces it is not kept with', () => {
  const words = ['x'.repeat(40), 'x'.repeat(41), ` ${'x'.repeat(40)} `, '\u{1F680}'.repeat(40), 'e\u0301'.repeat(40)];
  assert.deepEqual(words.map(isLabelLong), [false, true, false, false, false]);
});

test('AC2: the spelling in use is the one on the most tasks, of two on as many the first by the alphabet', () => {
  const tasks = [['launch', 'mobile'], null, ['Launch'], ['Launch', 'Mobile'], ['Site']];
  assert.deepEqual(
    labelsInUse(tasks),
    new Map([
      ['launch', 'Launch'],
      ['mobile', 'mobile'],
      ['site', 'Site'],
    ]),
  );
  assert.deepEqual(labelsInUse([['Mobile'], ['mobile']]), new Map([['mobile', 'mobile']]));
});

/** What a task had, what is said, and what is kept, where «Launch» and «Client feedback» are in use on other tasks. */
const KEPT: readonly (readonly [string, string[] | null, string[] | null, string[] | null])[] = [
  ['nothing said is none', null, null, null],
  ['spaces alone are none', null, [' ', ''], null],
  ['every label taken off is none', ['Launch'], [], null],
  [
    'other capitals and spaces are the label in use',
    null,
    [' LAUNCH ', 'client   feedback'],
    ['Launch', 'Client feedback'],
  ],
  ['a word not in use is kept as it is typed', null, [' Next  week '], ['Next week']],
  ['a letter typed as two signs is one', null, ['Cafe\u0301'], ['Caf\u00e9']],
  [
    'signs nobody can see are left out',
    null,
    ['La\u200Bun\u00ADch\uFEFF', '\u2060', 'A\u200Db', 'A\u200D\u{1F680}', '\u{1F680}\u200Db'],
    ['Launch', 'Ab', 'A\u{1F680}', '\u{1F680}b'],
  ],
  [
    'pictures joined into one stay one',
    null,
    ['\u{1F469}\u200D\u{1F4BB}', '\u{1F469}\u{1F3FD}\u200D\u{1F680} crew', '\u{1F3F3}\uFE0F\u200D\u{1F308}'],
    ['\u{1F469}\u200D\u{1F4BB}', '\u{1F469}\u{1F3FD}\u200D\u{1F680} crew', '\u{1F3F3}\uFE0F\u200D\u{1F308}'],
  ],
  ['a capital whose small letter is typed as two signs is that letter', null, ['\u01F0', 'J\u030C'], ['\u01F0']],
  ['a word said twice is kept once, as said first', null, ['Later', 'LATER', 'Site'], ['Later', 'Site']],
  ['the spelling on the task itself stays', ['launch'], ['launch', 'Site'], ['launch', 'Site']],
  ['a label of the task alone is written anew', ['later'], ['Later'], ['Later']],
  ['another order alone is no change', ['Site', 'Later'], ['Later', 'Site'], ['Site', 'Later']],
  ['one of two taken off leaves the other', ['Site', 'Later'], ['Later'], ['Later']],
  ['one in place of another is a change', ['Site', 'Later'], ['Site', 'Soon'], ['Site', 'Soon']],
];

for (const [name, had, said, kept] of KEPT) {
  test(`AC2: ${name}`, () => {
    const inUse = labelsInUse([['Launch'], ['Client feedback']]);
    assert.deepEqual(labelsKept(said, { had, inUse }), kept);
  });
}

test('labels nothing is known of are kept as they are typed', () => {
  assert.deepEqual(labelsKept(['Launch', 'launch ', 'Site']), ['Launch', 'Site']);
});

test('two words are one label whatever their capitals and spaces, and two when a sign of theirs differs', () => {
  const others = [' CLIENT   feedback ', 'Client\u200B feedback', 'Clientfeedback', 'Client-feedback', 'Client'];
  assert.deepEqual(
    others.map((other) => commonSpelling(other) === commonSpelling('Client feedback')),
    [true, true, false, false, false],
  );
});
