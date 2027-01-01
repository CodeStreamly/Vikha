// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The services of one workspace follow the workspace it holds: made over an empty copy, they serve the demo made in it
 * since, its parts and its agents' access, and sign people in with the client the copy uses since.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Parts } from '../../src/application/copyParts.ts';
import type { Services } from '../../src/interface/services.ts';
import { makeNewcomer } from '../copying.ts';
import { makeAuthorizationAsk, makeRegistration, RESOURCE } from '../factories.ts';
import { serveEmpty } from '../servingEmpty.ts';
import { takeIntoUse } from '../signInClients.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { RefusedError } from '../../src/domain/recording.ts';

/** Whether the plan, money, procurements, projects, decisions and profiles served are these parts themselves. */
function areThose(served: Services, parts: Parts): boolean[] {
  return [
    served.plan === parts.plans,
    served.money === parts.money,
    served.costs === parts.costs,
    served.projects === parts.projects,
    served.decisions === parts.decisions,
    served.profiles === parts.profiles,
  ];
}

/** All six. */
const ALL = [true, true, true, true, true, true];

/** An AI client no copy knows asking to be let in. */
const ASK = makeAuthorizationAsk({ clientId: '6f1c1f0e-3a52-4c7e-9a57-0d2f5b1c9e11' });

test('the plan, the books and the records served are those of the workspace held now, not of when they were made', async () => {
  const { memory, served } = await serveEmpty();
  const empty = memory.copy.parts();
  const before = areThose(served, empty);
  await memory.copy.welcome(makeNewcomer());
  assert.deepEqual([before, areThose(served, memory.copy.parts()), served.plan === empty.plans], [ALL, ALL, false]);
});

test('an AI client asks to be registered in, and the clients are listed of, the workspace held now; a token is the whole copy’s', async () => {
  const { memory, served, read } = await serveEmpty();
  const readFor = async (): Promise<unknown[]> => {
    read.length = 0;
    await assert.rejects(served.access.register(makeRegistration()), RefusedError);
    await served.tokens.stillGood('digest-1');
    await served.connections.list();
    return [...read];
  };
  const before = await readFor();
  await memory.copy.welcome(makeNewcomer());
  assert.deepEqual(
    [before, await readFor()],
    [
      [null, 'digest-1', null],
      ['workspace-2', 'digest-1', 'workspace-2'],
    ],
  );
});

/** The first mark told to one who sees everything and holds none, over these services. */
async function firstMark({ changes }: Services): Promise<string | null | undefined> {
  const rights = () => Promise.resolve(OWNERS_RIGHTS);
  const marks = changes.marks({ rights, email: null, held: null }, new AbortController().signal);
  return (await marks.next()).value;
}

test('a page that follows the workspace is told the mark of the plan, settings, members, roles and clients held now, each read once', async () => {
  const { memory, served, again, read } = await serveEmpty();
  await memory.copy.welcome(makeNewcomer());
  read.length = 0;
  const told = await firstMark(served);
  const readFor = [...read];
  assert.deepEqual(
    [told === (await firstMark(again())), readFor],
    [true, ['workspace-2', 'workspace-2', 'workspace-2', 'workspace-2']],
  );
});

test('the services copied into others keep every one that follows the workspace', async () => {
  const { memory, served } = await serveEmpty();
  const copied = { ...served };
  await assert.rejects(copied.access.check(ASK, RESOURCE), { name: 'AccessRefused' });
  assert.deepEqual(
    [areThose(copied, memory.copy.parts()), await copied.connections.list(), await copied.tokens.stillGood('digest-1')],
    [ALL, [], null],
  );
});

test('people sign in with the client the copy uses now, taken into use after the services were made', async () => {
  const { served, signing } = await serveEmpty();
  const before = served.signIn;
  await takeIntoUse(signing.own, signing.trials);
  assert.deepEqual([before, served.signIn === null], [null, false]);
});
