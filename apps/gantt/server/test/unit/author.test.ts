// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a change is recorded by, and whether they hold the rights they asked with once it is written.
 *
 * @remarks
 * It is the person the chart names for the caller; the author asked only for an owner the chart does not name, or the
 * workspace's agent key; nobody for anyone else.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { authorOf, BY_ITSELF, holdingStill, NoLongerInError, viewerOf } from '../../src/application/author.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { teamFrom } from '../../src/domain/team.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { makeEmptyPlan } from '../planning.ts';
import { makeRights } from '../rights.ts';

/** A plan with a project nobody is on. */
const PIER = makeEmptyPlan({ projects: [{ id: 'pier', name: 'Pier', priority: 1, team: [] }] });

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

/** What a save judged by the first of these is told when the second, or none, are held once it is written; null for a save that is made. */
async function toldOf(judgedBy: Rights, now: Rights | null): Promise<string | null> {
  const heldStill = holdingStill(
    judgedBy,
    'You are not in this workspace',
    async (ground) => now?.over(await ground()) ?? null,
  );
  return heldStill(() => Promise.resolve(PIER)).then(
    () => null,
    (error: unknown) => String(error),
  );
}

test('AC2: a save is made by rights held as they were, and by no others, wider ones among them', async () => {
  const [member, lead] = [makeRights({ role: 'member' }), makeRights({ role: 'manager' })];
  const changed =
    'NoLongerInError: What you may do in this workspace changed since you opened it. Look at it again, then make your change.';
  assert.deepEqual(
    [
      await toldOf(member, makeRights({ role: 'member' })),
      await toldOf(member, lead),
      await toldOf(lead, member),
      await toldOf(member, null),
    ],
    [null, changed, changed, 'NoLongerInError: You are not in this workspace'],
  );
});

test('AC4: rights made before a project came are held still over the plan that has it', async () => {
  const before = makeRights({ role: 'manager', projects: ['pier'] }).over(makeEmptyPlan());
  assert.equal(await toldOf(before, before), null);
});

test('what Vikha saves by itself is refused nothing, and no plan is drawn for it', async () => {
  const ground = (): Promise<never> => Promise.reject(new Error('drawn'));
  await assert.doesNotReject(BY_ITSELF.heldStill(ground));
  assert.equal(BY_ITSELF.rights.isOwner, true);
});
