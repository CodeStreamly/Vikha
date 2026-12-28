// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The key of a project kept in Vikha over HTTP: answered as it was made, refused by a fixed kind at its field, and
 * changed only by one who may say what the project is called (#816).
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), Nadia owning the copy.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { posted, read } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeAdding, makeAsked, makeHarbor } from '../ownProjects.ts';
import { makeProjectChange, renamingCopy } from '../projects.ts';

/** Dana's client, Dana kept so, over a copy that keeps «Harbor», numbered by `HB`, and what is known there. */
async function keyed(dana: Partial<WorkspaceMember>) {
  const copy = await renamingCopy();
  copy.projects.known = [...copy.projects.known, makeHarbor({ code: 'HB' })];
  await copy.plans.refresh();
  const swapped = { plan: copy.plans, projects: copy.naming };
  return { client: await danasClient('read', { dana, swapped }), projects: copy.projects };
}

/** The answer to «Harbor» given this key. */
const saved = async (client: DanasClient, code: string | null): Promise<[number, unknown]> =>
  read(
    await client.fetch(
      fromDana(posted('/api/projects/harbor', { project: { code }, seen: 0, change: makeProjectChange() })),
    ),
  );

/** The answer to a project called «Pier» made with this key. */
const made = async (client: DanasClient, code: string | null): Promise<[number, unknown]> =>
  read(
    await client.fetch(
      fromDana(posted('/api/projects', { project: makeAsked({ name: 'Pier', code }), change: makeAdding() })),
    ),
  );

/** The refusal of a key that is none. */
const SHAPE = {
  ...{ error: 'the key takes 2 to 10 Latin letters and digits, a letter first', field: 'code', kind: 'key-shape' },
};

test('#816 AC1: a project made with its key left empty is answered with the one made of its name', async () => {
  const { client } = await keyed({ role: 'manager' });
  const [status, answer] = await made(client, '');
  assert.equal(status, 200);
  assert.partialDeepStrictEqual(answer, { project: { id: 'pier', code: 'PIER' } });
});

test('#816 AC1, AC3: a key is changed on the project, one that is none is refused by its kind, and it is never taken away', async () => {
  const { client } = await keyed({ role: 'manager' });
  assert.deepEqual(
    [await saved(client, '2B'), await saved(client, '')],
    [
      [422, SHAPE],
      [422, SHAPE],
    ],
  );
  assert.deepEqual(await made(client, 'P'), [422, SHAPE]);
  const [status, answer] = await saved(client, 'hrb');
  assert.equal(status, 200);
  assert.partialDeepStrictEqual(answer, { project: { code: 'HRB' } });
});

test('#816 AC2: a taken key names the project that has it only to one who sees that project', async () => {
  const [all, some] = [
    await keyed({ role: 'manager' }),
    await keyed({ role: 'manager', access: { projects: ['acmewebsite'] } }),
  ];
  const taken = { field: 'code', kind: 'name-taken', name: 'HB' };
  assert.deepEqual(await made(all.client, 'HB'), [
    422,
    { ...taken, error: '«HB» is taken by «Harbor»', holder: { name: 'Harbor', former: false } },
  ]);
  assert.deepEqual(await made(some.client, 'HB'), [422, { ...taken, error: '«HB» is taken by another project' }]);
});

test('#816 AC7: one who may not change what a project is called sends it another key and changes nothing', async () => {
  const { client, projects } = await keyed({ role: 'member' });
  const before = [projects.known, projects.writes];
  assert.deepEqual(await saved(client, 'HRB'), [403, { error: 'You may not change what the projects are called' }]);
  assert.deepEqual([projects.known, projects.writes], before);
});
