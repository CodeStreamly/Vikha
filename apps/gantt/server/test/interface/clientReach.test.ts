// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What one whose role is client is answered of the plan: nothing of a project, also of one they were given by hand,
 * while what is opened to a client there is not kept; one of the team given the same project is answered it.
 *
 * @remarks
 * Dana (`dev-1`) signs in and has an AI client let in (`test/grantPeople.ts`), over the plan of a site and an app; the
 * role comes after, as one whose role is client lets none in.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { exportRead } from '../../src/interface/exportFile.ts';
import { read, toCopy } from '../authorizing.ts';
import { makeTwoProjectPlan } from '../exporting.ts';
import { danasPlanClient, fromDana, toldBy } from '../grantPeople.ts';
import type { AccessRole } from '../setAreas.ts';

/** The tasks and the projects of an answer, by their keys and ids. */
const ANSWERED = z
  .object({
    plan: z.object({ items: z.array(z.object({ key: z.string() })), projects: z.array(z.object({ id: z.string() })) }),
  })
  .transform(({ plan }) => [...plan.items.map(({ key }) => key), ...plan.projects.map(({ id }) => id)]);

/** What Dana, of this role and given these projects, is answered: on the page, by her AI client and in the export. */
async function answeredTo(role: AccessRole, projects: string[] | 'all'): Promise<string[][]> {
  const dana = await danasPlanClient(makeTwoProjectPlan(), {});
  await dana.setDana({ role, access: { projects } });
  const [, opened] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const told: unknown = JSON.parse(await toldBy(dana, 'read_plan'));
  const file = exportRead(await (await dana.fetch(fromDana(toCopy('/api/export')))).text());
  return [ANSWERED.parse(opened), ANSWERED.parse(told), ANSWERED.parse(file)];
}

test('a client is answered nothing of a project they were given, nor of every one; a member is answered theirs', async () => {
  assert.deepEqual(
    [await answeredTo('client', ['site']), await answeredTo('client', 'all'), await answeredTo('member', ['site'])],
    [
      [[], [], []],
      [[], [], []],
      [
        ['AC-1', 'site'],
        ['AC-1', 'site'],
        ['AC-1', 'site'],
      ],
    ],
  );
});
