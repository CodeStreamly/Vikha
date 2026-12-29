// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A member with no card on the team over HTTP and MCP: listed by their email to one who may see the people and to
 * nobody else, and their own rights changed at once in an open page and for an open agent.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import type { SeatTold } from '../../src/domain/rolesTold.ts';
import { EventReader, followedOver } from '../changing.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, toldBy } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { asDana, makeSignedInApp } from '../signedIn.ts';
import { makeSignedIn } from '../signingIn.ts';

/** Omar, on no card of the team, finance unless changed. */
function makeOmar(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', ...over });
}

/** The members kept, each set by Nadia. */
async function makeKept(...members: WorkspaceMember[]): Promise<MemoryMembers> {
  const store = new MemoryMembers();
  for (const member of members) await store.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  return store;
}

/** What Dana's card says of her. */
const DANAS = { name: 'Dana', account: 'dev-1', email: makeEmail() };

/** Dana, on the team, with this level in the people area. */
function makeDana(people: 'none' | 'view'): WorkspaceMember {
  return workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'member', access: { areas: { people } } });
}

/** A member as the list sends them: Dana unless changed. */
function makeRow(over: Partial<WorkspaceMember> = {}): Partial<SeatTold> {
  const { role = 'member' } = over;
  const isOwner = role === 'owner';
  const word = isOwner ? 'owner' : 'member';
  const given = { word, roles: isOwner ? [] : [{ role, projects: 'all' as const }], except: [] } as const;
  return { email: makeEmail(), person: 'dev-1', access: {}, state: 'active', ...given, ...over, role };
}

test('AC1: one who sees the people is sent a member off the team by their email', async () => {
  const send = await asDana(makeEmail('nadia'), await makeKept(makeOmar({ state: 'invited' })));
  const [status, body] = await send('/api/members');
  assert.deepEqual(
    [status, body],
    [
      200,
      {
        members: [
          makeRow({ email: makeEmail('nadia'), person: null, role: 'owner' }),
          makeRow(),
          makeRow({ email: makeEmail('omar'), person: null, role: 'finance', state: 'invited' }),
        ],
        roles: [],
      },
    ],
  );
});

test('#457: the session says what the person themselves may do, whether they may see the people or not', async () => {
  const session = z.object({ person: z.object({ rights: z.unknown() }) });
  const MEMBER = { role: 'member', state: 'active', word: 'member', roles: [{ role: 'member', projects: 'all' }] };
  const peopleOpen = (does: readonly 'see'[]) => {
    const row = { do: does, whose: 'projects' };
    return { projects: 'all', can: { people: row, clients: row } };
  };
  const rightsOf = async (dana: WorkspaceMember): Promise<unknown> => {
    const send = await asDana(makeEmail('nadia'), await makeKept(dana, makeOmar()));
    return session.parse((await send('/api/session'))[1]).person.rights;
  };
  assert.deepEqual(
    [await rightsOf(makeDana('none')), await rightsOf(makeDana('view'))],
    [
      { ...MEMBER, access: { areas: { people: 'none' } }, except: [peopleOpen([])] },
      { ...MEMBER, access: { areas: { people: 'view' } }, except: [peopleOpen(['see'])] },
    ],
  );
});

test('AC4: one without the people area is sent neither the row nor the address, on any page they open', async () => {
  const [closed, open] = [
    await asDana(makeEmail('nadia'), await makeKept(makeDana('none'), makeOmar())),
    await asDana(makeEmail('nadia'), await makeKept(makeDana('view'), makeOmar())),
  ];
  const paths = ['/api/members', '/api/plan', '/api/session', '/api/workspace', '/api/workspaces', '/api/settings'];
  const naming = async (send: typeof closed): Promise<string[]> => {
    const bodies = await Promise.all(paths.map(async (path) => [path, JSON.stringify(await send(path))] as const));
    return bodies.filter(([, body]) => body.includes(makeEmail('omar'))).map(([path]) => path);
  };
  assert.deepEqual(
    [await naming(closed), await naming(open), await closed('/api/members')],
    [[], ['/api/members'], [403, { error: 'You may not view the people of this workspace' }]],
  );
});

test('#377: an address the copy made for a name is nobody’s mailbox, so its row is not sent', async () => {
  const send = await asDana(nameEmail('Ola'), await makeKept(makeOmar()));
  const [, body] = await send('/api/members');
  assert.deepEqual(
    [JSON.stringify(body).includes('vikha.localhost'), JSON.stringify(body).includes(makeEmail('omar'))],
    [false, true],
  );
});

test('#377: one who entered by name is sent as their card says once they are on the team', async () => {
  const { app, memory } = await makeSignedInApp(nameEmail('Ola'));
  const card = { name: 'Ola', account: 'dev-8', email: nameEmail('Ola') };
  await memory.copy.edit(
    (held) => ({ ...held, settings: { ...held.settings, team: { person: [card, { ...card, ...DANAS }] } } }),
    { by: nameEmail('Ola'), comment: '', summary: 'Team' },
  );
  const headers = { Host: '127.0.0.1', Cookie: 'vikha_access=access-1' };
  const answer = await app.fetch(new Request('http://127.0.0.1/api/members', { headers }));
  assert.deepEqual(await answer.json(), {
    members: [makeRow({ email: nameEmail('Ola'), person: 'dev-8', role: 'owner' }), makeRow()],
    roles: [],
  });
});

test('AC2: a member off the team is told at once that their rights changed, in the page they have open', async () => {
  const members = await makeKept(makeOmar());
  const over = await services(folder(), new KeptReports());
  const { changes, feed } = followedOver(over);
  const { app, identities, memory } = await makeSignedInApp(makeEmail('nadia'), members, { swapped: { changes } });
  identities.live.set('access-1', makeSignedIn({ email: makeEmail('Omar') }));
  memory.belonging.theirs.set(makeEmail('omar'), ['workspace-1']);
  const headers = { Host: '127.0.0.1', Cookie: 'vikha_access=access-1' };
  const read = (path: string) => app.fetch(new Request(`http://127.0.0.1${path}`, { headers }));
  const events = new EventReader(await read('/api/changes'));
  const before = await events.next();
  const rates = [(await read('/api/rates?date=2026-12-01&currency=EUR')).status];
  await members.keep('workspace-1', { member: makeOmar({ role: 'member' }), by: makeEmail('nadia'), note: '' });
  feed.tell('workspace-1');
  const after = await events.next();
  rates.push((await read('/api/rates?date=2026-12-01&currency=EUR')).status);
  await events.leave();
  assert.deepEqual([before?.['event'], after?.['event'], rates], ['now', 'changed', [200, 403]]);
  assert.notEqual(after?.['id']?.split('.')[0], before?.['id']?.split('.')[0]);
});

test('AC2, AC4: the agent of one off the team reads by their rights now, and no address without the people area', async () => {
  const omar = { email: makeEmail('omar'), person: null };
  const client = await danasClient('read', { dana: omar, signedIn: { email: makeEmail('omar') } });
  const people = [await toldBy(client, 'read_people')];
  await client.setDana({ ...omar, access: { areas: { people: 'none' } } });
  people.push(await toldBy(client, 'read_people'));
  assert.deepEqual(
    people.map((text) => [text.includes('dev-1'), text.includes(makeEmail()), text.includes(makeEmail('omar'))]),
    [
      [true, true, false],
      [true, false, false],
    ],
  );
});
