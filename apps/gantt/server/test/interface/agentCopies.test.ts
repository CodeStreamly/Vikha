// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An agent asks for a copy of the data: what its person may have it is given a link to, with how much there is, and what
 * they may not it is refused with why.
 *
 * @remarks
 * Dana's agent asks (`test/savingCopies.ts`); the plan is of two projects, «Harbor site» (`site`) and `app`, unless a test says.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { MACHINE, SERVER, sharedCopy } from '../sharedCopy.ts';
import { tool } from '../agent.ts';
import { makeEmail } from '../factories.ts';
import { makeFileLink } from '../fileLinks.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { keptCopies, ownersAgent, savingAgent } from '../savingCopies.ts';

/** What an agent is answered when the day is the tests' own and the first link is made. */
function makeGiven(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const times = { at: '2027-01-15T08:00:00.000Z', until: '2027-01-15T08:10:00.000Z' };
  return { link: 'http://127.0.0.1/mcp/copy?key=secret-1', ...times, tasks: 2, payments: 5, people: 3, ...over };
}

test('AC1: a copy of the workspace is a link, its moment, how much it holds and until when it works', async () => {
  const { save } = await savingAgent();
  assert.deepEqual(await save({ of: 'workspace' }), [false, makeGiven()]);
});

test('AC1: one whose person is not shown the money is told of no payments, never of none kept', async () => {
  const { save } = await savingAgent({ role: 'member' });
  assert.deepEqual(await save({ of: 'workspace' }), [false, makeGiven({ payments: null })]);
});

test('AC1: a client allowed only to read is given it too', async () => {
  const { save, client } = await savingAgent();
  await client.store.setRights('client-2', 'read');
  assert.deepEqual(await save({ of: 'workspace' }), [false, makeGiven()]);
});

test('AC1: the link is kept by the digest of its secret, for the workspace, through the client that asked', async () => {
  const { save, links } = await savingAgent();
  await save({ of: 'workspace' });
  assert.deepEqual([...links.links], [['sha:secret-1', makeFileLink({ workspace: 'workspace-1', grant: 'client-2' })]]);
});

test('AC4: a copy of one project holds what there is of it alone, who changed its money named, by its id or its name', async () => {
  const { save, links } = await savingAgent();
  const answers = [
    await save({ of: 'project', project: 'site' }),
    await save({ of: 'project', project: 'HARBOR SITE' }),
  ];
  const second = { link: 'http://127.0.0.1/mcp/copy?key=secret-2' };
  const held = { tasks: 1, payments: 2, people: 2 };
  assert.deepEqual(answers, [
    [false, makeGiven(held)],
    [false, makeGiven({ ...held, ...second })],
  ]);
  assert.deepEqual(
    [...links.links.values()].map(({ of, project }) => [of, project]),
    [
      ['project', 'site'],
      ['project', 'site'],
    ],
  );
});

test('AC4: a project its person does not see is answered as one that does not exist, and no link is made', async () => {
  const { save, links } = await savingAgent({ role: 'manager', access: { projects: ['site'] } });
  const answers = [await save({ of: 'project', project: 'app' }), await save({ of: 'project', project: 'none' })];
  assert.deepEqual(answers, [
    [true, 'No project «app» among those that may be seen'],
    [true, 'No project «none» among those that may be seen'],
  ]);
  assert.equal(links.links.size, 0);
});

test('AC4: a project left out, or named for a file of more, is refused, never answered with the whole', async () => {
  const { save, links } = await savingAgent();
  const why = 'A project is named for a copy of one project, and for no other';
  const answers = [
    await save({ of: 'project' }),
    await save({ of: 'workspace', project: 'site' }),
    await save({ of: 'everything', project: 'site' }),
  ];
  assert.deepEqual(
    [answers, links.links.size],
    [
      [
        [true, why],
        [true, why],
        [true, why],
      ],
      0,
    ],
  );
});

/** The copy on its own machine, and on a server. */
const PLACES = [
  ['its own machine', []],
  ['a server', [SERVER]],
] as const;

test.each(PLACES)(
  'AC5: on %s the owner’s agent is given a link to everything, with how much there is',
  async (_, hosts) => {
    const { save, files, log } = await ownersAgent({ hosts });
    assert.deepEqual(await save({ of: 'everything' }), [false, makeGiven({ tasks: 7, payments: 5, people: 3 })]);
    assert.deepEqual([files.made, log.at], [0, null]);
  },
);

const OWNERS_ALONE = 'Only the owner of this copy saves all of its data';

test.each(PLACES)('AC5: on %s the agent of anybody else is refused and told who may', async (_, hosts) => {
  const { save, links, client } = await ownersAgent({ hosts, owner: makeEmail('nadia') });
  const asMember = await save({ of: 'everything' });
  await client.setDana({ role: 'manager', access: { areas: { settings: 'edit' } } });
  assert.deepEqual(
    [asMember, await save({ of: 'everything' })],
    [
      [true, OWNERS_ALONE],
      [true, OWNERS_ALONE],
    ],
  );
  assert.equal(links.links.size, 0);
});

test('AC5: the owner’s agent that may only read is refused: all of the data is more than it reads', async () => {
  const { save, links } = await ownersAgent({ rights: 'read' });
  const why =
    'This client may only read: the person who connected it can let it record changes in Settings → Connections';
  assert.deepEqual([await save({ of: 'everything' }), links.links.size], [[true, why], 0]);
});

test('AC5: the copy’s owner by name is given everything where they may change the settings, and only there', async () => {
  const copy = { owner: makeEmail('nadia'), namedOwner: makeEmail(), hosts: [SERVER] };
  const { save, client } = await ownersAgent(copy);
  const asMember = await save({ of: 'everything' });
  await client.setDana({ role: 'manager', access: { areas: { settings: 'edit' } } });
  const [isRefused] = await save({ of: 'everything' });
  assert.deepEqual([asMember, isRefused], [[true, OWNERS_ALONE], false]);
});

test('AC5: a workspace’s key opens everything on the copy’s own machine when its owner has the copy, and never on a server', async () => {
  const answered = async (host: string, workspace: 'acme' | 'lumen'): Promise<boolean> => {
    const { agentOf } = await sharedCopy(host, keptCopies().swapped);
    return (await tool(agentOf(workspace), 'save_copy', { of: 'everything' })) === OWNERS_ALONE;
  };
  const refused = [await answered(MACHINE, 'acme'), await answered(MACHINE, 'lumen'), await answered(SERVER, 'acme')];
  assert.deepEqual(refused, [false, true, true]);
});

const DELETED = 'The workspace was deleted meanwhile, so no copy of it can be saved';

test('AC3: a workspace deleted while a copy is asked for leaves no link, and the agent is told why', async () => {
  const { swapped, log, links } = keptCopies();
  const { agentOf, first } = await sharedCopy(MACHINE, swapped);
  const counted = await log.counts();
  log.counts = async () => {
    await first.remove({ by: { email: makeEmail('nadia') }, name: 'Acme' });
    return counted;
  };
  const told = await tool(agentOf('acme'), 'save_copy', { of: 'everything' });
  assert.deepEqual([told, links.links.size], [DELETED, 0]);
});

test('AC3: a workspace deleted as its link is kept is told so too, and nothing is reported', async () => {
  const { save, links, reports } = await savingAgent();
  links.keep = () => Promise.reject(new RefusedError('This copy holds no workspace yet'));
  assert.deepEqual([await save({ of: 'workspace' }), reports.reports], [[true, DELETED], []]);
});
