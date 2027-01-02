// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Everything the copy holds, by a link its owner's agent was given: the file «Save backup» gives, and nothing to one who
 * owns the copy no more.
 *
 * @remarks
 * What makes it the last backup: `savedSaid.test.ts`.
 *
 * Dana owns the copy and her agent asks (`test/savingCopies.ts`); the file is 13 bytes in two pieces.
 */
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'vitest';
import { makeEmail } from '../factories.ts';
import { linkIn, openedBy, ownersAgent } from '../savingCopies.ts';
import { SERVER } from '../sharedCopy.ts';

/** What a link that gives nothing answers. */
const GONE = { status: 404, hasData: false };

/** Whether an answer gives the data, and its status. */
async function givenIn(answer: Response): Promise<typeof GONE> {
  return { status: answer.status, hasData: (await answer.text()).includes('invented') };
}

test.each([
  ['its own machine', []],
  ['a server', [SERVER]],
])(
  'AC5: on %s the link gives the backup’s file with what it holds, and its moment is no last backup’s by that alone',
  async (_, hosts) => {
    const { saved, log, links } = await ownersAgent({ hosts });
    const answer = await saved({ of: 'everything' });
    const named = ['Content-Type', 'Content-Length', 'Content-Disposition', 'Cache-Control', 'Referrer-Policy'];
    assert.deepEqual(
      [answer.status, ...[...named, 'X-Vikha-Backup'].map((name) => answer.headers.get(name))],
      [
        ...[200, 'application/octet-stream', '13', 'attachment; filename="vikha-2027-01-15-080000.dump"', 'no-store'],
        ...['no-referrer', '{"at":"2027-01-15T08:00:00.000Z","bytes":13,"items":7,"payments":5,"people":3}'],
      ],
    );
    assert.deepEqual([await answer.text(), log.at], ['invented data', null]);
    assert.deepEqual(
      links.lines.map(({ summary }) => summary),
      ['Agent on behalf of Dana: saved a copy of all the data of this Vikha, by Acme Agent'],
    );
  },
);

test('AC5: a file left before its end is let go', async () => {
  const { saved, files } = await ownersAgent();
  const reader = (await saved({ of: 'everything' })).body?.getReader();
  await reader?.read();
  await reader?.cancel();
  await reader?.closed;
  assert.equal(await Promise.race([files.left.then(() => 'let go'), setImmediate('held')]), 'let go');
});

test('AC5: one who leaves while the file is being made calls it off, and nothing is reported', async () => {
  const { client, save, files, log, reports } = await ownersAgent();
  const { promise, resolve } = Promise.withResolvers<undefined>();
  files.ready = promise.then(() => undefined);
  const leaving = new AbortController();
  const answer = openedBy(client.fetch, linkIn(await save({ of: 'everything' })), { signal: leaving.signal });
  await files.asked;
  leaving.abort();
  resolve(undefined);
  assert.deepEqual([(await answer).status, files.made, log.at, reports.reports], [499, 0, null, []]);
});

test('AC3: once its asker owns the copy no more, or their client may only read, no file is made', async () => {
  const given = async (lose: (agent: Awaited<ReturnType<typeof ownersAgent>>) => unknown): Promise<unknown> => {
    const agent = await ownersAgent({ hosts: [SERVER] });
    const link = linkIn(await agent.save({ of: 'everything' }));
    await lose(agent);
    return [await givenIn(await openedBy(agent.client.fetch, link)), agent.files.made, agent.links.lines];
  };
  const answers = [
    await given(({ client }) => Object.assign(client.workspaces.kept?.settings ?? {}, { owner: makeEmail('nadia') })),
    await given(({ client }) => client.store.setRights('client-2', 'read')),
  ];
  assert.deepEqual(answers, [
    [GONE, 0, []],
    [GONE, 0, []],
  ]);
});

test('AC3: one disconnected while the file is being made is not given it, and it is let go', async () => {
  const { client, save, files, log, links } = await ownersAgent();
  const { promise, resolve } = Promise.withResolvers<undefined>();
  files.ready = promise.then(() => undefined);
  const answer = openedBy(client.fetch, linkIn(await save({ of: 'everything' })));
  await files.asked;
  await client.store.revokeGrant('client-2');
  resolve(undefined);
  assert.deepEqual([await givenIn(await answer), log.at, links.lines], [GONE, null, []]);
  await files.left;
});

test('AC5: while another file is being made the link says to wait and to ask anew', async () => {
  const { client, save, files } = await ownersAgent();
  const { promise, resolve } = Promise.withResolvers<undefined>();
  files.ready = promise.then(() => undefined);
  const links = [linkIn(await save({ of: 'everything' })), linkIn(await save({ of: 'everything' }))] as const;
  const first = openedBy(client.fetch, links[0]);
  await files.asked;
  const second = await openedBy(client.fetch, links[1]);
  resolve(undefined);
  const why = 'The data is being saved already: wait for that file. Ask your agent for a new link';
  assert.deepEqual([second.status, await second.json(), (await first).status], [422, { error: why }, 200]);
});

test('AC5: a file that could not be made is said with why, and the link is asked for anew', async () => {
  const { saved, files } = await ownersAgent();
  files.failure = new Error('pg_dump: error: the server went away\nand more');
  const answer = await saved({ of: 'everything' });
  const why =
    'The data could not be saved to a file: pg_dump: error: the server went away. Ask your agent for a new link';
  assert.partialDeepStrictEqual([answer.status, await answer.json()], [502, { error: why }]);
});
