// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A link alone, with no other word of its tasks changed, moves the mark of a person who sees a task of it, so their open
 * page reads the plan again; who sees neither hears nothing.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { KeptLink } from '../../src/domain/keptLinks.ts';
import { seenMark } from '../../src/domain/seenMark.ts';
import { makeKeptLink } from '../links.ts';
import { makeEmptyPlan, makeMilestone, makeViewer, viewerOver } from '../planning.ts';
import { ROLE_TEMPLATES, type Access } from '../setAreas.ts';
import { makeShown } from '../shown.ts';

/** Two tasks of the site, two of the app. */
const ITEMS = ['SITE-1', 'SITE-2', 'APP-1', 'APP-2'].map((key) =>
  makeMilestone({ key, type: 'task', project: key.startsWith('SITE') ? 'site' : 'app' }),
);

/** One who works in the site alone. */
const SITE_ALONE: Access = { ...ROLE_TEMPLATES.member, projects: ['site'] };

/** The mark of one with this access over these links, its digest left out. */
function markOf(links: readonly KeptLink[], access: Access): string {
  const projects = ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] }));
  const plan = makeEmptyPlan({ projects, items: ITEMS, links: [...links] });
  const shown = makeShown({ built: { plan, notes: [] } });
  return seenMark(shown, viewerOver(plan, makeViewer(access, 'dev-1')), (text) => text);
}

test.each([
  ['both of their project', 'SITE-1', 'SITE-2', true],
  ['one of their project', 'SITE-1', 'APP-1', true],
  ['one of their project, which is waited for', 'APP-1', 'SITE-1', true],
  ['neither', 'APP-1', 'APP-2', false],
])('AC7: a link of two tasks, %s, moves the mark of one who works in the site', (_of, from, to, isMoved) => {
  const links = [makeKeptLink({ from, to })];
  assert.equal(markOf(links, SITE_ALONE) !== markOf([], SITE_ALONE), isMoved);
  assert.notEqual(markOf(links, ROLE_TEMPLATES.owner), markOf([], ROLE_TEMPLATES.owner));
});

test('AC7: a link made again after it was taken away moves the mark by its id alone', () => {
  const made = (id: string): string => markOf([makeKeptLink({ id, from: 'SITE-1', to: 'SITE-2' })], SITE_ALONE);
  assert.notEqual(made('link-1'), made('link-2'));
  assert.equal(made('link-1'), made('link-1'));
});
