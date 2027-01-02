// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom a project made is opened to and who is said to have added the tracker's: the maker by their address in lower
 * case; with none, as the owner's own agent has none, nobody and the person the change names.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { SavingAsker } from '../../src/application/author.ts';
import { makeAdding, makeAsked, makeFound, makeMaker, makePickAsked } from '../ownProjects.ts';
import { renamingCopy } from '../projects.ts';

/** Dana, who sees the website alone, known by their address and by none. */
const MAKERS: readonly SavingAsker[] = [makeMaker(['acmewebsite']), { ...makeMaker(['acmewebsite']), email: null }];

test('a project made is opened to its maker by their address, and to nobody when there is none', async () => {
  const { naming, projects } = await renamingCopy();
  for (const [at, maker] of MAKERS.entries()) {
    await naming.add(maker, makeAsked({ name: `Harbor ${String(at)}` }), makeAdding());
  }
  assert.deepEqual(projects.openedTo, ['dana@acme.example', null]);
});

test('the tracker’s project read too is said to be added by its maker, with no address by whom the change names', async () => {
  const { naming, projects } = await renamingCopy();
  const added: string[] = [];
  projects.reads = {
    chosen: () => [],
    add: (key, { by }) => Promise.resolve(void added.push(`${key} by ${by}`)),
  };
  for (const [at, maker] of MAKERS.entries()) {
    const found = makeFound({ key: `HRB${String(at)}`, name: `Harbor ${String(at)}`, source: `t-9${String(at)}` });
    await naming.pick(maker, { asked: makePickAsked(), found }, makeAdding());
  }
  assert.deepEqual(
    [added, projects.openedTo],
    [
      ['HRB0 by dana@acme.example', 'HRB1 by pm-1'],
      ['dana@acme.example', null],
    ],
  );
});
