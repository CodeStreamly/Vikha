// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a change is recorded by: the person the chart names for the caller; the author asked only for an owner the chart
 * does not name, or the workspace's agent key; nobody for anyone else.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { authorOf, NoLongerInError, viewerOf } from '../../src/application/author.ts';
import { teamFrom } from '../../src/domain/team.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { makeRights } from '../rights.ts';

/** A copy holding this workspace (none when null), over the fixtures' team. */
function makeCopy(held: Workspace | null): Parameters<typeof authorOf>[0] {
  return { held: () => held, team: async () => teamFrom(makeSeedTeam()) };
}

/** Acme kept with Pat as its owner, and these matches. */
function ownedByPat(matches: Record<string, string | null> = {}): Workspace {
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('pat'), matches });
  return makeKeptWorkspace({ settings });
}

test('each caller is recorded by who the chart names them, else as the owner chooses, else as nobody', async () => {
  const seen = await Promise.all([
    authorOf(makeCopy(ownedByPat()), makeEmail(), 'pm-1'),
    authorOf(makeCopy(ownedByPat({ [makeEmail('pat')]: 'pm-1' })), makeEmail('pat'), 'dev-1'),
    authorOf(makeCopy(ownedByPat()), makeEmail('pat'), 'dev-1'),
    authorOf(makeCopy(ownedByPat()), makeEmail('lee'), 'dev-1'),
    authorOf(makeCopy(ownedByPat({ [makeEmail('pat')]: 'pm-1' })), null, 'dev-1'),
    authorOf(makeCopy(ownedByPat()), null, 'dev-1'),
    authorOf(makeCopy(null), null, 'dev-1'),
    authorOf(makeCopy(null), makeEmail(), 'pm-1'),
  ]);
  assert.deepEqual(seen, ['dev-1', 'pm-1', 'dev-1', '', 'pm-1', 'dev-1', 'dev-1', '']);
});

test('one asking looks as who the chart names them, beside the workspace’s own people', async () => {
  const rights = makeRights({ role: 'member' });
  const [dana, nobody] = [
    await viewerOf(makeCopy(ownedByPat()), { rights }),
    await viewerOf(makeCopy(null), { rights }),
  ];
  assert.deepEqual([dana.rights, nobody.rights], [rights, rights]);
  assert.deepEqual([dana.team, nobody.team], [new Set(['dev-1', 'pm-1']), new Set(['dev-1', 'pm-1'])]);
});

test('a refusal once a wait was over is reported by its own name, with why', () => {
  assert.equal(
    String(new NoLongerInError('You are not in this workspace')),
    'NoLongerInError: You are not in this workspace',
  );
});
