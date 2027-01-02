// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The link an agent was given, opened: the page's own export of it, once, within ten minutes and only while whoever
 * asked may have it, and a line in the workspace's history of what was given.
 *
 * @remarks
 * Dana's agent asks (`test/savingCopies.ts`) and whoever holds the link opens it, with nothing but the link.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { exportRead } from '../../src/interface/exportFile.ts';
import { LOG } from '../../src/interface/log.ts';
import { toCopy } from '../authorizing.ts';
import { app, KEY, tool } from '../agent.ts';
import { keyDigest } from '../../src/interface/agentKey.ts';
import { MemoryAgentKeys } from '../agentKeys.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana } from '../grantPeople.ts';
import { keptCopies, linkIn, openedBy, savingAgent } from '../savingCopies.ts';

/** The one answer of a link that gives nothing. */
const GONE = [
  404,
  '{"error":"This link gives no file: it opens once, within ten minutes, while whoever asked for it may have the file. ' +
    'Ask your agent for a new link"}',
];

/** An answer as its status and its text. */
async function statusAndText(answer: Response): Promise<[number, string]> {
  return [answer.status, await answer.text()];
}

test('AC2: the link gives the very file the page’s export gives the person, and says how long it is', async () => {
  const { client, saved } = await savingAgent();
  const [given, shown] = [await saved({ of: 'workspace' }), await client.fetch(fromDana(toCopy('/api/export')))];
  const text = await given.text();
  const bytes = Buffer.byteLength(text);
  assert.deepEqual([given.status, text], [200, await shown.text()]);
  const named = ['Content-Disposition', 'Content-Length', 'Cache-Control', 'Referrer-Policy', 'X-Vikha-Backup'];
  assert.deepEqual(
    named.map((name) => given.headers.get(name)),
    [
      'attachment; filename="vikha-workspace-2026-12-04.json"',
      String(bytes),
      'no-store',
      'no-referrer',
      `{"at":"2027-01-15T08:00:00.000Z","bytes":${String(bytes)},"items":2,"payments":5,"people":3}`,
    ],
  );
});

test('AC2: one who sees no money is given none, and no file holds a secret, a sign-in or a member’s rights', async () => {
  const { saved } = await savingAgent({ role: 'member' });
  const text = await (await saved({ of: 'workspace' })).text();
  const held = ['token-1', 'access-1', 'secret-1', 'secret-2', keyDigest(KEY), '"role":"member"'];
  assert.deepEqual([exportRead(text).money, held.filter((one) => text.includes(one))], [null, []]);
});

test('AC2: a right given or taken after the link was made holds when it is opened', async () => {
  const { client, save } = await savingAgent();
  const link = linkIn(await save({ of: 'workspace' }));
  await client.setDana({ role: 'member' });
  assert.equal(exportRead(await (await openedBy(client.fetch, link)).text()).money, null);
});

test('AC4: the link to one project gives that project alone, under its name', async () => {
  const { client, saved } = await savingAgent();
  const page = await client.fetch(fromDana(toCopy('/api/export?project=site')));
  const given = await saved({ of: 'project', project: 'site' });
  const text = await given.text();
  const shown = [exportRead(text).project, given.headers.get('Content-Disposition')];
  assert.deepEqual([text, ...shown], [await page.text(), 'site', 'attachment; filename="vikha-site-2026-12-04.json"']);
});

test('AC3: a link opened a second time gives nothing and says to ask for a new one', async () => {
  const { client, save } = await savingAgent();
  const link = linkIn(await save({ of: 'workspace' }));
  const first = await openedBy(client.fetch, link);
  assert.deepEqual([first.status, await statusAndText(await openedBy(client.fetch, link))], [200, GONE]);
});

test('AC3: a link opens until its ten minutes are over and not at their end', async () => {
  const { client, save, moment } = await savingAgent();
  const links = [linkIn(await save({ of: 'workspace' })), linkIn(await save({ of: 'workspace' }))] as const;
  moment.at += 599;
  const before = await openedBy(client.fetch, links[0]);
  moment.at += 1;
  assert.deepEqual([before.status, await statusAndText(await openedBy(client.fetch, links[1]))], [200, GONE]);
});

test('AC3: a link nobody was given, and none at all, are answered as one that was opened', async () => {
  const { client } = await savingAgent();
  const ways = ['?key=secret-9', '?key=', '', '?secret=secret-1'];
  const answers = await Promise.all(ways.map((way) => client.fetch(toCopy(`/mcp/copy${way}`)).then(statusAndText)));
  assert.deepEqual(answers, [GONE, GONE, GONE, GONE]);
});

/** What is done after the link was made, by why its asker may have the file no more. */
const LOST = [
  ['the person left the workspace', ({ client }) => client.setDana({ state: 'left' })],
  ['the client was disconnected', ({ client }) => client.store.revokeGrant('client-2')],
  ['the project is not among theirs any more', ({ client }) => client.setDana({ access: { projects: ['app'] } })],
] as const satisfies readonly (readonly [
  string,
  (agent: Awaited<ReturnType<typeof savingAgent>>) => Promise<unknown>,
])[];

test.each(LOST)('AC3: once %s the link gives nothing, in the same words, and leaves no line', async (_, lose) => {
  const agent = await savingAgent();
  const link = linkIn(await agent.save({ of: 'project', project: 'site' }));
  await lose(agent);
  const answer = await statusAndText(await openedBy(agent.client.fetch, link));
  assert.deepEqual([answer, agent.links.lines], [GONE, []]);
});

test('AC3: one who leaves the workspace while its plan is pulled is given none of it', async () => {
  const during = { act: (): Promise<unknown> => Promise.resolve() };
  const { client, save, links } = await savingAgent(undefined, () => during.act());
  const link = linkIn(await save({ of: 'workspace' }));
  during.act = () => client.setDana({ state: 'left' });
  assert.deepEqual([await statusAndText(await openedBy(client.fetch, link)), links.lines], [GONE, []]);
});

test('AC3: a link asked for with the workspace’s key gives nothing once another key took its place', async () => {
  const [kept, agentKeys] = [keptCopies(), new MemoryAgentKeys(keyDigest(KEY))];
  const fetch = await app(undefined, { ...kept.swapped, agentKeys });
  const made = async (): Promise<string> =>
    linkIn([false, JSON.parse(await tool(fetch, 'save_copy', { of: 'workspace' }))]);
  const [early, late] = [await made(), await made()];
  const first = await openedBy(fetch, early);
  agentKeys.digestKept = keyDigest('k4y');
  assert.deepEqual([first.status, await statusAndText(await openedBy(fetch, late))], [200, GONE]);
});

test('AC3: a link asked what it is, or written to, is not used up', async () => {
  const { client, save } = await savingAgent();
  const link = linkIn(await save({ of: 'workspace' }));
  const statuses: number[] = [];
  for (const method of ['HEAD', 'POST', 'DELETE']) {
    statuses.push((await openedBy(client.fetch, link, { method })).status);
  }
  assert.deepEqual([statuses, (await openedBy(client.fetch, link)).status], [[501, 404, 404], 200]);
});

test('AC3: the log tells that a link was opened and never the secret in it', async () => {
  const { client, save } = await savingAgent();
  const link = linkIn(await save({ of: 'workspace' }));
  const [lines, sink] = [new Array<string>(), LOG.sink];
  LOG.sink = { write: (text: string) => lines.push(text) };
  await openedBy(client.fetch, link);
  LOG.sink = sink;
  const logged = lines.join('');
  assert.deepEqual([logged.includes('"path":"/mcp/copy"'), logged.includes('secret-1')], [true, false]);
});

test('AC6: the history keeps for whom, by which agent and of what each copy was given', async () => {
  const { saved, links } = await savingAgent();
  await saved({ of: 'workspace' });
  await saved({ of: 'project', project: 'site' });
  const line = { workspace: 'workspace-1', by: makeEmail(), comment: '' };
  assert.deepEqual(links.lines, [
    { ...line, summary: 'Agent on behalf of Dana: saved a copy of the workspace, by Acme Agent' },
    { ...line, summary: 'Agent on behalf of Dana: saved a copy of the project Harbor site, by Acme Agent' },
  ]);
});

test('AC6: a link that was never opened leaves no line', async () => {
  const { save, links } = await savingAgent();
  await save({ of: 'workspace' });
  assert.deepEqual(links.lines, []);
});

test('AC6: a copy whose line could not be kept is not given', async () => {
  const { saved, links } = await savingAgent();
  links.failure = new Error('the database is down');
  const answer = await saved({ of: 'workspace' });
  assert.deepEqual([answer.status, (await answer.text()).includes('vikha-export')], [500, false]);
});

test('AC6: a copy asked for with a workspace’s key is told as its agent’s, for its owner where it has one', async () => {
  const [unowned, owned] = [keptCopies(), keptCopies()];
  const fetch = await app(undefined, unowned.swapped);
  const { fetch: beside } = await danasClient('read', { swapped: owned.swapped });
  for (const one of [fetch, beside])
    await openedBy(one, linkIn([false, JSON.parse(await tool(one, 'save_copy', { of: 'workspace' }))]));
  const summary = "Agent: saved a copy of the workspace, by the workspace's agent key";
  const line = { workspace: 'workspace-1', comment: '', summary };
  assert.deepEqual(
    [unowned.links.lines, owned.links.lines],
    [[{ ...line, by: 'Agent' }], [{ ...line, by: makeEmail('nadia') }]],
  );
});

test('AC6: a copy is given by no client that is gone as its line is written, and never told as the key’s', async () => {
  const { client, save, links } = await savingAgent();
  const link = linkIn(await save({ of: 'workspace' }));
  client.store.connections = () => Promise.resolve([]);
  assert.deepEqual([await statusAndText(await openedBy(client.fetch, link)), links.lines], [GONE, []]);
});
