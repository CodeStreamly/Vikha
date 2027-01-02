// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a workspace that was kept is told as one that may have been, never as nothing kept, when the workspace
 * could not be held again after it; and the next request is answered by what was kept.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LostAnswerError, StoreAwayError } from '../../src/application/ports.ts';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import type { EditIfNeeded } from '../../src/domain/teamPlace.ts';
import { openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';

/** A line of the history. */
const LINE: WorkspaceEntry = { by: makeEmail('nadia'), comment: '', summary: 'Changed' };

/** The workspace called otherwise. */
const RENAMED: EditIfNeeded = (held) => ({ ...held, name: 'Lumen Works' });

/** What a busy database answers. */
const busy = (): Promise<never> => Promise.reject(new StoreAwayError('The database is busy'));

/** Acme held by a server that is told nothing of what is kept. */
async function openAcme(): Promise<MemoryCopy> {
  const acme = await openKeptCopy();
  acme.store.isTelling = false;
  return acme;
}

/** The method of this object finds the database busy once. */
function busyOnce<Of extends object>(of: Of, method: keyof Of): void {
  const answer = of[method];
  const once = (): Promise<never> => {
    Object.assign(of, { [method]: answer });
    return busy();
  };
  Object.assign(of, { [method]: once });
}

/** What the next request finds the workspace called, and the projects it reads. */
async function foundNext({ copy }: MemoryCopy): Promise<readonly unknown[]> {
  await copy.heldAsKept();
  return [copy.held()?.name, copy.held()?.settings.tracker.projects];
}

test('settings that were kept are told as maybe kept when the workspace could not be held again', async () => {
  const acme = await openAcme();
  busyOnce(acme.deps, 'partsOf');
  await assert.rejects(acme.copy.edit(RENAMED, LINE), LostAnswerError);
  assert.equal(acme.copy.held()?.name, 'Acme');
  assert.deepEqual(await foundNext(acme), ['Lumen Works', ['ACME']]);
});

test('what was kept beside the workspace is told as maybe kept when it could not be read again', async () => {
  const acme = await openAcme();
  busyOnce(acme.store, 'asKept');
  await assert.rejects(
    acme.copy.keptBeside(() => acme.store.readToo('NEW', LINE)),
    LostAnswerError,
  );
  assert.deepEqual(await foundNext(acme), ['Acme', ['ACME', 'NEW']]);
});

test('a workspace that was deleted is told as maybe deleted when the empty copy could not be held', async () => {
  const acme = await openAcme();
  await acme.copy.enter(makeEmail('nadia'));
  busyOnce(acme.deps, 'partsOf');
  await assert.rejects(acme.copy.remove({ by: { email: makeEmail('nadia') }, name: 'Acme' }), LostAnswerError);
  assert.equal(acme.store.kept, null);
  assert.deepEqual(await foundNext(acme), [undefined, undefined]);
});

test('a change a busy database did not keep is told as not kept', async () => {
  const acme = await openAcme();
  busyOnce(acme.store, 'change');
  await assert.rejects(acme.copy.edit(RENAMED, LINE), StoreAwayError);
  await assert.rejects(acme.copy.keptBeside(busy), StoreAwayError);
  assert.equal(acme.store.kept?.name, 'Acme');
});
