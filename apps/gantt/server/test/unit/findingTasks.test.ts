// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Finding tasks through the use case: only among those the asker may see once the plan has come, so that neither what is
 * found, its count, its blockers nor what is told as unknown says anything of a task they may not.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Asker } from '../../src/application/author.ts';
import { findTasks } from '../../src/application/findingTasks.ts';
import type { LastPlan } from '../../src/application/planAsked.ts';
import { OWNERS_RIGHTS, type Rights } from '../../src/domain/rights.ts';
import type { TaskAsk } from '../../src/domain/taskAsk.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeTwoSites } from '../finding.ts';
import { rightsBy, rightsOn } from '../rights.ts';
import { askerWith } from '../savers.ts';

/** The owner's rights over the site alone. */
const SITE_ONLY = rightsOn(['site']);

/** What this ask finds for one with these rights, or with others once the plan had to be waited for. */
function asked(ask: TaskAsk, rights: Rights, then?: Rights): ReturnType<typeof findTasks> {
  const workspace = { team: () => Promise.resolve(teamFrom(makeSeedTeam())) };
  const last: LastPlan['last'] = async (waited) => {
    if (then !== undefined) await waited?.();
    return { plan: makeTwoSites(), notes: [] };
  };
  const again = (): Promise<Asker> => Promise.resolve(askerWith(then ?? rights, makeEmail()));
  const reader = { ...askerWith(rights, makeEmail()), again };
  return findTasks({ plan: { last }, workspace }, { ...ask, skip: 0, limit: 20 }, reader);
}

/** What the ask tells them: how many, which, what each waits on, what is not known and what words are in none. */
async function told(...asking: Parameters<typeof asked>): Promise<unknown[]> {
  const { total, tasks, unknown, missing } = await asked(...asking);
  return [total, tasks.map(({ item, waitsOn }) => [item.key, waitsOn]), unknown, missing];
}

test('AC4: a task the asker may not see is neither found nor counted, and is told by no key where it holds up one of theirs', async () => {
  const words = { words: 'checkout' };
  const [cart, held] = [
    ['HARB-2', []],
    ['HARB-1', ['HARB-2', null]],
  ];
  assert.deepEqual(
    [await told(words, SITE_ONLY), await told(words, OWNERS_RIGHTS)],
    [
      [2, [held, cart], [], []],
      [3, [['HARB-1', ['HARB-2', 'PIER-2']], cart, ['PIER-2', []]], [], []],
    ],
  );
});

test('AC4: a word that only a task they may not see holds is told as one no task has', async () => {
  assert.deepEqual(await told({ words: 'mooring' }, SITE_ONLY), [0, [], [], ['mooring']]);
  assert.deepEqual(await told({ words: 'mooring' }, OWNERS_RIGHTS), [1, [['PIER-2', []]], [], []]);
});

test.each([
  ['project', 'projects', 'pier'],
  ['milestone', 'epics', 'PIER-1'],
  ['label', 'labels', 'Quay'],
])('AC4: a %s they may not see is told in the words of one that is not there', async (kind, field, name) => {
  const why = (said: string): string => `No ${kind} «${said}» among those that may be seen`;
  assert.deepEqual(
    [await told({ [field]: [name] }, SITE_ONLY), await told({ [field]: ['Nowhere'] }, SITE_ONLY)],
    [
      [0, [], [why(name)], []],
      [0, [], [why('Nowhere')], []],
    ],
  );
  const [, , unknown] = await told({ [field]: [name] }, OWNERS_RIGHTS);
  assert.deepEqual(unknown, []);
});

test('AC4: a milestone is found by its key with blanks around it, in letters of any case', async () => {
  assert.deepEqual(await told({ epics: [' pier-1 '] }, OWNERS_RIGHTS), [1, [['PIER-2', []]], [], []]);
});

test('AC4: one who sees the site alone by the time the plan has come is told of its tasks alone', async () => {
  const words = { words: 'checkout' };
  assert.deepEqual(await told(words, OWNERS_RIGHTS, SITE_ONLY), await told(words, SITE_ONLY));
  assert.deepEqual(await told({ words: 'mooring' }, OWNERS_RIGHTS, SITE_ONLY), [0, [], [], ['mooring']]);
});

test('AC4: one who sees only their own tasks finds those alone, held by one closed to them', async () => {
  const own = { id: 'own', name: 'Own', can: { tasks: { do: ['see'], whose: 'own' } } } as const;
  const rights = rightsBy(own, makeTwoSites(), { person: 'dev-1' });
  assert.deepEqual(await told({ words: 'checkout' }, rights), [1, [['HARB-1', [null]]], [], []]);
});

test('AC4: a task of a project that came after the rights were read is found for one let into it', async () => {
  const reader = { id: 'reader', name: 'Reader', can: { tasks: { do: ['see'], whose: 'projects' } } } as const;
  const before = { projects: [{ id: 'site', team: [] }], people: [] };
  const rights = rightsBy(reader, before, { projects: ['site', 'pier'] });
  assert.deepEqual(await told({ projects: ['Acme pier'], words: 'mooring' }, rights), [1, [['PIER-2', []]], [], []]);
});
