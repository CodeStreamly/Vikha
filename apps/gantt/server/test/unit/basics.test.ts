// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The small readings every part shares: an issue's basics, a comment's text, days, who a time off event is for, and
 * the team file's people.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { addDays, byKeys, byText, day, isDay } from '../../src/domain/days.ts';
import { adfText, basics, histories } from '../../src/infrastructure/atlassian/basics.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { dayRange, isFor } from '../../src/domain/timeOff.ts';
import { makeFields, makeTimeOff } from '../factories.ts';
import { team } from '../support.ts';

test('the basics of a full issue', () => {
  assert.deepEqual(basics(makeFields()), {
    summary: 'Launch',
    typeName: 'Story',
    statusName: 'In Progress',
    category: 'indeterminate',
    assignee: 'acc-1',
    parent: 'AC-68',
    due: '2026-12-04',
    updated: '2026-12-01',
  });
});

test('the basics of an issue with nothing set', () => {
  assert.deepEqual(basics({ assignee: null, parent: null, duedate: null }), {
    summary: '',
    typeName: '',
    statusName: '',
    category: '',
    assignee: null,
    parent: null,
    due: null,
    updated: null,
  });
});

test('the changes of an issue are in the order they were made, those Jira gives no moment of before the rest', () => {
  const [first, last] = [{ created: '2026-11-20T10:00:00.000+0200' }, { created: '2026-12-01T10:00:00.000+0200' }];
  const undated = { author: { accountId: 'dev-1' } };
  const inOrder = [
    [last, first],
    [last, undated, first],
    [undated, last, first],
  ].map((entries) => histories({ key: 'AC-1', changelog: { histories: entries } }));
  assert.deepEqual(inOrder, [
    [first, last],
    [undated, first, last],
    [undated, first, last],
  ]);
  assert.deepEqual(histories({ key: 'AC-1' }), []);
});

test('a day is cut from a timestamp, and a short value is none', () => {
  assert.equal(day('2026-12-01T10:00:00.000+0200'), '2026-12-01');
  assert.equal(day('2026-12'), null);
  assert.equal(day(null), null);
});

test('a real day is told from text that only looks like one', () => {
  assert.deepEqual(['2026-02-28', '2026-02-30', '2026-13-01', '20261201', 'soon'].map(isDay), [
    true,
    false,
    false,
    false,
    false,
  ]);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('rows are ordered by their keys in turn', () => {
  const rows = [
    ['b', 1],
    ['a', 2],
    ['a', 1],
  ] as const;
  assert.deepEqual([...rows].sort(byKeys((row) => row)), [
    ['a', 1],
    ['a', 2],
    ['b', 1],
  ]);
});

test('texts order by code point, and a text is level with itself', () => {
  assert.deepEqual([byText('a', 'b'), byText('b', 'a'), byText('a', 'a'), byText('Z', 'a')], [-1, 1, 0, -1]);
});

test('a row with a key the other lacks comes after it, and rows with the same keys are level', () => {
  const order = byKeys((row: readonly string[]) => row);
  assert.deepEqual([order(['a', 'b'], ['a']), order(['a', 'b'], ['a', 'b'])], [1, 0]);
});

test('the text of a comment keeps its lines and drops empty parts', () => {
  const body = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Waiting ' },
          { type: 'text', text: 'for texts' },
        ],
      },
      { type: 'paragraph', content: [] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'text', text: 'one' }] }] },
    ],
  };
  assert.equal(adfText(body), 'Waiting for texts\none');
  assert.equal(adfText('plain'), 'plain');
  assert.equal(adfText(undefined), '');
  assert.equal(adfText({ type: 'text' }), '');
});

test('an event is for a person named by a whole word, any case, any alias', () => {
  const event = makeTimeOff({ summary: 'Vacation — kym', first: '2026-12-01' });
  assert.equal(isFor(event, ['Kim', 'Kym']), true);
  assert.equal(isFor({ ...event, summary: 'Vacation — Kymberly' }, ['Kym']), false);
  assert.equal(isFor(event, ['', 'Ray']), false);
  assert.equal(
    isFor({ ...event, summary: '\u0412\u0456\u0434\u043f\u0443\u0441\u0442\u043a\u0430 — \u0414\u0430\u043d\u0430' }, [
      '\u0434\u0430\u043d\u0430',
    ]),
    true,
  );
  assert.equal(isFor({ ...event, summary: 'Day off (a.b+c)' }, ['a.b+c']), true);
});

test('days off read one day or an inclusive range', () => {
  assert.deepEqual(dayRange('A', '2026-11-18'), ['2026-11-18', '2026-11-18']);
  assert.deepEqual(dayRange('A', '2026-11-23..2026-11-27'), ['2026-11-23', '2026-11-27']);
});

test('a bad day off names the person', () => {
  assert.throws(() => dayRange('A', '2026-11-31'), /person A: bad away date '2026-11-31'/);
  assert.throws(() => dayRange('A', '2026-11-01..2026-11-02..2026-11-03'), RangeError);
});

test('the fixture team reads as expected', () => {
  assert.deepEqual(
    team().members.map((m) => [m.name, m.email]),
    [
      ['Dana', 'dana@acme.example'],
      ['Pat', ''],
    ],
  );
  assert.equal(team().timezone, 'Europe/Kyiv');
});

test('a team file says little and the rest takes its defaults', () => {
  const plain = teamFrom({ person: [{ name: 'Zed', account: 'z' }] });
  assert.deepEqual(plain, {
    timezone: 'Europe/Kyiv',
    members: [{ id: 'z', name: 'Zed', weekHours: 40, aliases: [], email: '', away: [] }],
  });
  assert.throws(() => teamFrom({ person: [{ name: 'Zed', account: 'z', away: ['soon'] }] }), /Zed/);
});

test('a team file with no people is an empty team in the default time zone', () => {
  assert.deepEqual(teamFrom({}), { timezone: 'Europe/Kyiv', members: [] });
  assert.deepEqual(teamFrom({ timezone: 'Europe/Warsaw', person: [] }), { timezone: 'Europe/Warsaw', members: [] });
});
