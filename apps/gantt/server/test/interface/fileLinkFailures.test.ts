// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A link whose file could not be given, whatever failed: the link is used, so the answer says to ask for a new one and
 * never to try again; a link that could not be taken is not used and says when to.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { LostAnswerError, StoreAwayError } from '../../src/application/ports.ts';
import { linkIn, openedBy, ownersAgent, savingAgent } from '../savingCopies.ts';

/** The agent that asks for a file of this. */
const agentFor = (of: 'workspace' | 'everything'): ReturnType<typeof savingAgent> =>
  of === 'workspace' ? savingAgent() : ownersAgent();

/** An answer as its status, when to try again, and what it says is wrong. */
async function failureIn(answer: Response): Promise<unknown[]> {
  const { error } = z.object({ error: z.string() }).parse(await answer.json());
  return [answer.status, answer.headers.get('Retry-After'), error];
}

const [AWAY, LOST] = [new StoreAwayError('The database is busy'), new LostAnswerError('the commit was not answered')];
const BUSY = "Vikha's database did not answer in time";
const UNKNOWN = 'no answer from the server, so it is not known whether it was kept';

test.each([
  ['workspace', AWAY, 503, BUSY],
  ['everything', AWAY, 503, BUSY],
  ['workspace', LOST, 500, UNKNOWN],
  ['everything', LOST, 500, UNKNOWN],
  ['workspace', new Error('no such column'), 500, 'Something went wrong on the server'],
] as const)(
  'AC3: a taken link to %s whose file fails (%s) says to ask for a new one, and not to try again',
  async (of, failure, status, why) => {
    const { saved, links, reports } = await agentFor(of);
    links.failure = failure;
    assert.deepEqual(await failureIn(await saved({ of })), [status, null, `${why}. Ask your agent for a new link`]);
    assert.deepEqual(
      reports.reports.map(([error]) => error),
      [failure],
    );
  },
);

test('AC3: a link that could not be taken says when to try again, and gives its file then', async () => {
  const { client, save, links } = await savingAgent();
  const [link, take] = [linkIn(await save({ of: 'workspace' })), links.take.bind(links)];
  links.take = () => Promise.reject(AWAY);
  const first = await failureIn(await openedBy(client.fetch, link));
  links.take = take;
  assert.deepEqual(
    [first, (await openedBy(client.fetch, link)).status],
    [[503, '60', `${BUSY}: try again in a minute`], 200],
  );
});

test('AC3: an agent whose link could not be kept for a busy database is told to try again, and that is reported', async () => {
  const { save, links, reports } = await savingAgent();
  links.keep = () => Promise.reject(AWAY);
  const answer = await save({ of: 'workspace' });
  assert.deepEqual(
    [answer, reports.reports.map(([error]) => error)],
    [[true, `${BUSY}: try again in a minute`], [AWAY]],
  );
});
