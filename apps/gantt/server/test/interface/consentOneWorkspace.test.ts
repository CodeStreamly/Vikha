// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The answer of today's consent page, which names one workspace: the client let into it and going on in the others, and
 * a workspace where the person's role is client neither offered nor taken.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { authorizeQuery } from '../authorizing.ts';
import { HOME, pickAt, QUILLBROOK, type AnswerAt } from '../hostBrowser.ts';
import { letIntoBoth, lettingIn, makeQuillbrook, rowsIn, standing, type LettingIn } from '../lettingIn.ts';
import { makeMembership } from '../switching.ts';

/** Allow the client, at this address, to propose in this workspace, or in the only one there is. */
function allowOne({ browser }: LettingIn, workspace: string | null, origin = HOME): Promise<AnswerAt> {
  const request = authorizeQuery({ resource: `${origin}/mcp` });
  const body = { request, answer: 'allow', rights: 'propose', workspace };
  return browser.ask(`${origin}/mcp/consent`, { method: 'POST', body });
}

/** Ola's places: Acme, and Quillbrook as a client. */
const AS_CLIENT = { Ola: [makeMembership({ id: 'workspace-1' }), makeQuillbrook({ role: 'client' })] };

test('an answer that names one workspace lets the client into it, and its new tokens work in the others too', async () => {
  const made = await letIntoBoth();
  await pickAt(made.browser, HOME, 'quill-1');
  await allowOne(made, 'quill-1');
  await made.exchange('secret-4');
  assert.deepEqual(
    [standing(made.store).toSorted(), await made.foundWith('secret-5'), await made.foundWith()],
    [['quill-1 propose Ola', 'workspace-1 propose Ola'], ['quillbrook', 'acme'], 401],
  );
});

test('a workspace where the person’s role is client is refused with why, and only the rows tell of it', async () => {
  const made = await lettingIn(AS_CLIENT);
  const answer = await allowOne(made, 'quill-1');
  const window = await made.window();
  const rows = z.array(z.unknown()).parse(rowsIn(window, 'places'));
  assert.deepEqual(
    [answer.status, answer.body, made.store.codes.size, rowsIn(window, 'workspaces'), rows.length],
    [
      403,
      {
        error: 'Your role in this workspace is client, and a client lets no app into it: ask its owner',
        redirect: null,
      },
      0,
      [{ id: 'workspace-1', name: 'Acme' }],
      2,
    ],
  );
});

test.each([
  ['the only one that may be given is taken', AS_CLIENT, 200],
  [
    'the only one, the role in it client, is refused',
    { Ola: [makeMembership({ id: 'workspace-1', role: 'client' })] },
    403,
  ],
])('an answer that names no workspace: %s', async (_, people, status) => {
  assert.equal((await allowOne(await lettingIn(people), null)).status, status);
});

test('an answer that names none of several workspaces is asked to choose, and lets the client in nowhere', async () => {
  const made = await lettingIn();
  const { status, body } = await allowOne(made, null);
  assert.deepEqual(
    [status, body, made.store.codes.size],
    [400, { error: 'Choose the workspace the client may work in', redirect: null }, 0],
  );
});

test('at a workspace’s own address an answer that names another lets the client in nowhere', async () => {
  const made = await lettingIn();
  const { status, body } = await allowOne(made, 'workspace-1', QUILLBROOK);
  assert.deepEqual(
    [status, body, made.store.codes.size],
    [403, { error: 'You are not in this workspace', redirect: null }, 0],
  );
});
