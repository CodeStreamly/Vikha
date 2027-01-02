// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the exported file of one project tells of links with tasks of another, there or gone, told by the lines of its own. */
import assert from 'node:assert/strict';
import type { LinkStood, TaskChange } from '@vikha/domain';
import { test } from 'vitest';
import { exported } from '../../src/domain/exporting.ts';
import { makeTwoProjectPlan, makeWorkspaceView } from '../exporting.ts';
import { makeLinkLine } from '../links.ts';
import { makeViewer } from '../planning.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

/** What the owner's file, of this project or of them all, holds of a line of the site's task about one that is gone. */
function lineIn(project: string | null, stood: LinkStood): TaskChange | undefined {
  const line = makeLinkLine({ to: 'APP-77', comment: 'As APP-77', stood });
  const { items, ...plan } = makeTwoProjectPlan();
  const told = items.map((item) => (item.key === 'AC-1' ? { ...item, history: [line] } : item));
  const source = { plan: { ...plan, items: told }, view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03' };
  const file = exported(source, makeViewer(ROLE_TEMPLATES.owner), project);
  return file.plan.items.find(({ key }) => key === 'AC-1')?.history[0];
}

test('AC6: the file of one project names no task of another that is gone, nor the words said with it', () => {
  const line = lineIn('site', { type: 'task', project: 'app' });
  assert.partialDeepStrictEqual(line, { from: null, to: null, closed: true, comment: null });
  assert.equal(JSON.stringify(line).includes('APP-77'), false);
});

test('AC6: the file of the whole workspace names a task that is gone to who would be sent it', () => {
  const line = lineIn(null, { type: 'task', project: 'app' });
  assert.partialDeepStrictEqual(line, { to: 'APP-77', known: true, comment: 'As APP-77' });
});
