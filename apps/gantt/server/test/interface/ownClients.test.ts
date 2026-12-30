// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's own AI clients in Settings → Connections, whatever their rights to the workspace's settings: they see
 * where to connect one, see those they let in and end them; everybody else's are told to who manages the workspace alone.
 *
 * @remarks
 * Dana asks; Nadia owns Acme. `of-dana` is the client Dana let in and `of-omar` the one Omar did, both to propose.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type Role } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { makeAccess } from '../access.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeAgentClient, makeEmail, makeGrant, makeGrantPerson } from '../factories.ts';
import type { MemoryCopy } from '../copying.ts';
import type { MemoryAccess } from '../memoryAccess.ts';
import { makeSignedInApp, sendingAsDana, type Send } from '../signedIn.ts';
import type { AccessRole } from '../setAreas.ts';

/** Who let each client in. */
const PEOPLE = { 'of-dana': makeGrantPerson(), 'of-omar': makeGrantPerson({ email: makeEmail('omar'), name: 'Omar' }) };

/** A role that changes the settings without being shown them, and sees the people of its projects with their team. */
const SETTING: Role = {
  id: 'member',
  name: 'Setting',
  can: {
    settings: { do: ['change'], whose: 'all' },
    ...{ people: { do: ['see'], whose: 'projects' }, team: { do: ['see'], whose: 'projects' } },
  },
};

/** Dana in Acme in this role, with these clients let in. */
async function acmeWith(
  role: AccessRole,
  ids: readonly (keyof typeof PEOPLE)[] = ['of-dana', 'of-omar'],
  { roles = [], projects }: { readonly roles?: readonly Role[]; readonly projects?: readonly string[] } = {},
): Promise<{ readonly send: Send; readonly store: MemoryAccess; readonly memory: MemoryCopy }> {
  const [{ connections, store }, members] = [makeAccess(), new MemoryMembers()];
  await store.addClient(makeAgentClient());
  for (const id of ids) {
    const grant = makeGrant({ id, connection: id, rights: 'propose', person: PEOPLE[id] });
    store.grants.set(id, { ...grant, isRevoked: false, lastUsedAt: null });
  }
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role, access: { projects } });
  members.held.push(...roles);
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  const app = await makeSignedInApp(makeEmail('nadia'), members, { swapped: { connections } });
  return { send: sendingAsDana(app), store, memory: app.memory };
}

/** A client of the list, in words: its rights and, where told, the name of who let it in. */
const LISTED = z
  .looseObject({ id: z.string(), rights: z.string(), allowedBy: z.looseObject({ name: z.string() }).nullish() })
  .transform(({ id, rights, allowedBy }) => `${id} ${rights} ${allowedBy?.name ?? ''}`.trim());

/** The clients an answer lists. */
function listedIn([status, body]: readonly [number, unknown]): readonly [number, string[]] {
  return [status, z.object({ clients: LISTED.array() }).parse(body).clients];
}

/** What becomes of each client: its rights, or that it was ended. */
function kept({ grants }: MemoryAccess): string[] {
  return [...grants.values()].map(({ id, rights, isRevoked }) => `${id} ${isRevoked ? 'ended' : rights}`);
}

test.each(['manager', 'member', 'finance'] as const)(
  'AC6: a %s is shown the clients they let in themselves, and of no other',
  async (role) => {
    const { send } = await acmeWith(role);
    assert.deepEqual(listedIn(await send('/api/connections')), [200, ['of-dana propose Dana']]);
  },
);

test('one who manages the clients is told who let one in where they are told of that person at all', async () => {
  const { send } = await acmeWith('member', ['of-dana', 'of-omar'], { roles: [SETTING], projects: ['acmewebsite'] });
  assert.deepEqual(listedIn(await send('/api/connections')), [200, ['of-dana propose Dana', 'of-omar propose']]);
});

test('AC6: somebody on the reader’s own project is named beside the client they let in', async () => {
  const { send, memory } = await acmeWith('member', ['of-omar'], { roles: [SETTING], projects: ['acmewebsite'] });
  const before = listedIn(await send('/api/connections'));
  const omar = { name: 'Omar', account: 'pm-1', email: makeEmail('omar').toUpperCase() };
  await memory.copy.edit(
    (held) => ({
      ...held,
      settings: {
        ...held.settings,
        team: { person: [...(held.settings.team?.person ?? []).filter(({ account }) => account !== 'pm-1'), omar] },
      },
    }),
    { by: makeEmail('nadia'), comment: '', summary: 'Team' },
  );
  const after = listedIn(await send('/api/connections'));
  assert.deepEqual(
    [before, after],
    [
      [200, ['of-omar propose']],
      [200, ['of-omar propose Omar']],
    ],
  );
});

test('who manages the clients gives another person’s fewer rights and ends it; more only that person gives', async () => {
  const { send, store } = await acmeWith('member', ['of-dana', 'of-omar'], { roles: [SETTING] });
  await store.setRights('of-dana', 'read');
  const statuses = [
    (await send('/api/connections/of-omar', 'PUT', '{"rights":"read"}'))[0],
    (await send('/api/connections/of-dana', 'PUT', '{"rights":"propose"}'))[0],
  ];
  const more = await send('/api/connections/of-omar', 'PUT', '{"rights":"propose"}');
  const between = kept(store);
  const ended = (await send('/api/connections/of-omar', 'DELETE'))[0];
  assert.deepEqual(
    [statuses, more, between, ended, kept(store)],
    [
      [200, 200],
      [403, { error: 'Only the person who let this client in gives it more rights' }],
      ['of-dana propose', 'of-omar read'],
      200,
      ['of-dana propose', 'of-omar ended'],
    ],
  );
});

test('AC6: a member with no client yet is answered an empty list, so the page tells them where to connect one', async () => {
  const { send } = await acmeWith('member', ['of-omar']);
  assert.deepEqual(await send('/api/connections'), [200, { clients: [] }]);
});

test('AC6: a member gives their own client fewer rights and more again, and ends it', async () => {
  const { send, store } = await acmeWith('member');
  const answers = [
    await send('/api/connections/of-dana', 'PUT', '{"rights":"read"}'),
    await send('/api/connections/of-dana', 'PUT', '{"rights":"propose"}'),
    await send('/api/connections/of-dana', 'DELETE'),
  ];
  assert.deepEqual(
    [answers.map(listedIn), kept(store)],
    [
      [
        [200, ['of-dana read Dana']],
        [200, ['of-dana propose Dana']],
        [200, []],
      ],
      ['of-dana ended', 'of-omar propose'],
    ],
  );
});

test('AC6: somebody else’s client is to a member as one that is not there, and stays as it is', async () => {
  const { send, store } = await acmeWith('member');
  const asked = async (id: string): Promise<unknown[]> => [
    await send(`/api/connections/${id}`, 'PUT', '{"rights":"read"}'),
    await send(`/api/connections/${id}`, 'DELETE'),
    await send(`/api/connections/${id}/places`, 'PUT', '{"workspaces":[],"was":[]}'),
    await send(`/api/connections/${id}/everywhere`, 'DELETE'),
  ];
  const gone = [404, { error: 'This client is not connected any more' }];
  assert.deepEqual(
    [await asked('of-omar'), await asked('of-nobody'), kept(store)],
    [
      [gone, gone, gone, gone],
      [gone, gone, gone, gone],
      ['of-dana propose', 'of-omar propose'],
    ],
  );
});

test('AC6: a member ends their own client in every workspace', async () => {
  const { send, store } = await acmeWith('member');
  const ended = listedIn(await send('/api/connections/of-dana/everywhere', 'DELETE'));
  assert.deepEqual(
    [ended, kept(store)],
    [
      [200, []],
      ['of-dana ended', 'of-omar propose'],
    ],
  );
});

test('AC6: one whose role is client is answered an empty list while they have none from before', async () => {
  const { send } = await acmeWith('client', ['of-omar']);
  assert.deepEqual(await send('/api/connections'), [200, { clients: [] }]);
});

test('AC6: fewer rights given to a client by its workspace’s owner meanwhile stay, whatever its person asked', async () => {
  const { send, store } = await acmeWith('client');
  const [listed, meanwhile] = [store.connections.bind(store), ['read' as const]];
  store.connections = async () => {
    const clients = await listed();
    for (const rights of meanwhile.splice(0)) await store.setRights('of-dana', rights);
    return clients;
  };
  const answer = await send('/api/connections/of-dana', 'PUT', '{"rights":"propose"}');
  assert.deepEqual([listedIn(answer), kept(store)[0]], [[200, ['of-dana read Dana']], 'of-dana read']);
});

test('AC6: one whose role became client sees the client they let in before, gives it less and no more, and ends it', async () => {
  const { send, store } = await acmeWith('client');
  const [listed, less] = [
    await send('/api/connections'),
    await send('/api/connections/of-dana', 'PUT', '{"rights":"read"}'),
  ];
  const [same, more] = [
    await send('/api/connections/of-dana', 'PUT', '{"rights":"read"}'),
    await send('/api/connections/of-dana', 'PUT', '{"rights":"propose"}'),
  ];
  const before = kept(store);
  const ended = await send('/api/connections/of-dana', 'DELETE');
  assert.deepEqual(
    [[listed, less, same, ended].map(listedIn), more, before[0], kept(store)[0]],
    [
      [
        [200, ['of-dana propose Dana']],
        [200, ['of-dana read Dana']],
        [200, ['of-dana read Dana']],
        [200, []],
      ],
      [403, { error: 'Your role in this workspace is client, and a client lets no app into it: ask its owner' }],
      'of-dana read',
      'of-dana ended',
    ],
  );
});
