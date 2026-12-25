// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker's projects a workspace reads, as one text and back: the same choice is the same text whatever its order,
 * every project the account may see is a choice of its own, and a reader that knows one project is given the first.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { oneProject, projectsIn, projectsText } from '../src/trackerProjects.ts';

test('the same projects are the same text, whatever their order and however often each is named', () => {
  assert.deepEqual(
    [projectsText(['LUM', 'ACME']), projectsText(['ACME', 'LUM', 'ACME']), projectsText(['ACME'])],
    ['ACME,LUM', 'ACME,LUM', 'ACME'],
  );
});

test('no project is an empty text, and every project a text no key can be', () => {
  assert.deepEqual([projectsText([]), projectsText('all')], ['', '*']);
});

test('a text names its projects in its order and in capitals, the spaces around them, the empty ones and the repeated dropped', () => {
  assert.deepEqual(
    [projectsIn('ACME'), projectsIn(' lum ,Acme,, LUM'), projectsIn(''), projectsIn(' , '), projectsIn('*')],
    [['ACME'], ['LUM', 'ACME'], [], [], 'all'],
  );
});

test('a reader that knows one project is given the first chosen, and none for every project or none', () => {
  assert.deepEqual([oneProject(['LUM', 'ACME']), oneProject([]), oneProject('all')], ['LUM', '', '']);
});
