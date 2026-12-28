// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom to ask for a project (#729): who makes none is told which of the team do, by their ids on the plan alone.
 *
 * @remarks
 * Nadia owns the copy and is on no team; the team is the fixtures': Dana (`dev-1`), known by her email, and Pat
 * (`pm-1`), known by none.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { read, toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana } from '../grantPeople.ts';

/** What Dana, kept so, is told of making projects over a copy this person owns, signed in as this email. */
async function toldTo(
  dana: Partial<WorkspaceMember>,
  owner = makeEmail('nadia'),
  email = makeEmail(),
): Promise<unknown> {
  const client = await danasClient('read', { owner, dana, signedIn: { email } });
  const [, answer] = await read(await client.fetch(fromDana(toCopy('/api/session'))));
  const making = z.object({ newProjects: z.unknown().optional(), projectMakers: z.unknown().optional() });
  return z.object({ person: making }).parse(answer).person;
}

test('AC6: a member is told the ids of the team’s people who make projects, and nobody the team does not name', async () => {
  const omar = { email: makeEmail('omar'), role: 'member' } as const;
  assert.deepEqual(await toldTo(omar, makeEmail(), makeEmail('omar')), { projectMakers: ['dev-1'] });
  assert.deepEqual(await toldTo({ role: 'member' }), { projectMakers: [] });
});

test('AC6: a client of the workspace is told of nobody', async () => {
  assert.deepEqual(await toldTo({ email: makeEmail('omar'), role: 'client' }, makeEmail(), makeEmail('omar')), {});
});

test('AC6: who makes projects is told that alone', async () => {
  assert.deepEqual(await toldTo({ role: 'manager' }), { newProjects: true });
});

test('AC6: one whose access was taken away is told of nobody', async () => {
  const omar = { email: makeEmail('omar'), role: 'member', state: 'left' } as const;
  assert.deepEqual(await toldTo(omar, makeEmail(), makeEmail('omar')), {});
});
