// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The roles of the workspace over HTTP: a change of one, what each refusal says, and to whom the roles are sent. */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { posted, read, toCopy } from '../authorizing.ts';
import { makeOwnRole, makeSeat, SEEN } from '../changingRoles.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeInvitee } from '../inviting.ts';
import { answeredOnPage, EVERYTHING } from '../oneRight.ts';
import { namedCopyApp } from '../serving.ts';

/** A change of a role as the page sends it: Analyst made as a copy of the member's, unless said. */
function makeSave(
  role: Readonly<Record<string, unknown>> = {},
  change: Readonly<Record<string, unknown>> = {},
): object {
  const sent = { id: null, from: 'member', name: 'Analyst', can: { plan: SEEN }, client: true, ready: true, ...role };
  const said = { action: 'role.add', seen: null, to: null, by: 'dev-1', comment: 'For Omar', summary: 'Made a role' };
  return { role: sent, change: { ...said, ...change } };
}

/** The app with Dana as the workspace's owner, or with this seat in Nadia's. */
function asOwner(): Promise<DanasClient> {
  return danasClient('read', { owner: makeEmail() });
}

/** What the app answers Dana to this body at this path. */
async function sent(dana: DanasClient, path: string, body: object, method = 'POST'): Promise<[number, unknown]> {
  const [status, answer] = await read(await dana.fetch(new Request(fromDana(posted(path, body)), { method })));
  return [status, answer];
}

/** What the app answers Dana at this path. */
async function got(dana: DanasClient, path: string): Promise<unknown> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy(path))));
  return answer;
}

/** The change of the role that is kept, opened over it as it is. */
const edited = (role: Readonly<Record<string, unknown>>, change: Readonly<Record<string, unknown>> = {}): object =>
  makeSave({ ...makeOwnRole(), ...role }, { action: 'role.edit', seen: makeOwnRole(), ...change });

test('AC3: a role made is answered as it is kept, its id the server’s, with who made it and what they said', async () => {
  const dana = await asOwner();
  const [status, body] = await sent(dana, '/api/workspace/roles', makeSave({ id: 'mine' }));
  const [kept] = dana.members.held;
  assert.match(kept?.id ?? '', /^[0-9a-f-]{36}$/u);
  assert.deepEqual(
    [status, body, dana.members.roleChanges],
    [
      200,
      { role: { id: kept?.id, from: 'member', name: 'Analyst', can: { plan: SEEN } } },
      [{ by: makeEmail(), agent: null, action: 'role.add', summary: 'Made a role', comment: 'For Omar' }],
    ],
  );
});

test('a role kept with any act of a kind sees that kind too, and one with none stays closed', async () => {
  const dana = await asOwner();
  const can = { roles: { do: ['change'], whose: 'all' }, costs: { do: [], whose: 'all' }, plan: SEEN };
  await sent(dana, '/api/workspace/roles', makeSave({ can }));
  const [made] = dana.members.held;
  const seen = { roles: { do: ['see', 'change'], whose: 'all' }, plan: SEEN };
  const edit = makeSave({ ...made, can }, { action: 'role.edit', seen: made });
  const [status] = await sent(dana, '/api/workspace/roles', edit);
  assert.deepEqual([made?.can.roles, made?.can.costs?.do ?? [], made?.can.plan], [seen.roles, [], seen.plan]);
  assert.deepEqual([status, dana.members.held[0]?.can], [200, made?.can]);
});

test('a refusal says its kind and what it is of', async () => {
  const dana = await asOwner();
  dana.members.held.push(makeOwnRole());
  await dana.members.keep('workspace-1', { member: makeSeat('omar', { role: 'R-1' }), by: makeEmail(), note: '' });
  const refused = async (body: object): Promise<unknown> => {
    const [status, answer] = await sent(dana, '/api/workspace/roles', body);
    return [status, { ...Object(answer), error: undefined }];
  };
  const gone = { error: undefined, kind: 'changed', now: null };
  assert.deepEqual(
    [
      await refused(makeSave()),
      await refused(makeSave({ from: null })),
      await refused(edited({}, { seen: makeOwnRole({ can: {} }) })),
      await refused(edited({}, { seen: { ...makeOwnRole(), name: null } })),
      await refused(edited({ id: 'R-9' })),
      await refused(edited({}, { action: 'role.remove', to: null })),
      await refused(edited({}, { action: 'role.remove', to: 'client' })),
    ],
    [
      [422, { error: undefined, field: 'name', kind: 'name-taken' }],
      [422, { error: undefined, field: 'from', kind: 'gone' }],
      [409, { error: undefined, kind: 'changed', now: makeOwnRole() }],
      [409, { error: undefined, kind: 'changed', now: makeOwnRole() }],
      [409, gone],
      [422, { error: undefined, field: 'to', kind: 'empty', people: 1 }],
      [422, { error: undefined, field: 'to', kind: 'mark' }],
    ],
  );
});

test('AC7: one who gives what they do not have is told which act it is, and nothing is kept', async () => {
  const dana = await danasClient('read', { dana: { role: 'R-5', access: { projects: 'all' } } });
  const roles = { do: ['see', 'create'], whose: 'all' } as const;
  dana.members.held.push(makeOwnRole({ id: 'R-5', name: 'Keeper', can: { roles } }));
  const [status, body] = await sent(dana, '/api/workspace/roles', makeSave());
  assert.partialDeepStrictEqual([status, body], [403, { kind: 'right', of: { kind: 'plan', act: 'see' } }]);
  assert.equal(dana.members.held.length, 1);
});

test('a kind, an act or a reach there is not, and a change with nothing said of what it was opened over, are malformed', async () => {
  const dana = await asOwner();
  const statusOf = async (body: object): Promise<number> => (await sent(dana, '/api/workspace/roles', body))[0];
  assert.deepEqual(
    [
      await statusOf(makeSave({ can: { wages: SEEN } })),
      await statusOf(makeSave({ can: { plan: { do: ['burn'], whose: 'all' } } })),
      await statusOf(makeSave({ can: { plan: { do: ['see'], whose: 'moon' } } })),
      await statusOf(makeSave({ can: { plan: { ...SEEN, note: 'mine' } } })),
      await statusOf(edited({}, { seen: null })),
      await statusOf(edited({}, { action: 'role.burn' })),
    ],
    [400, 400, 400, 400, 400, 400],
  );
});

test('a change nobody sends is said to be no change of a role, and one with no name is asked for one', async () => {
  const dana = await asOwner();
  dana.members.held.push(makeOwnRole());
  const [status, body] = await sent(dana, '/api/workspace/roles', edited({}, { action: 'role.burn' }));
  assert.equal(status, 400);
  assert.match(JSON.stringify(body), /"not a change of a role the chart sends: /u);
  const unnamed = [makeSave({ name: null }), edited({ name: null })];
  const asked = await Promise.all(unnamed.map((one) => sent(dana, '/api/workspace/roles', one)));
  const empty = { field: 'name', kind: 'empty' };
  assert.partialDeepStrictEqual(asked, [
    [422, empty],
    [422, empty],
  ]);
});

test('a name is kept with each letter and its accent as one', async () => {
  const dana = await asOwner();
  await sent(dana, '/api/workspace/roles', makeSave({ name: 'Rene\u0301' }));
  assert.deepEqual(
    dana.members.held.map(({ name }) => name),
    ['Ren\u00e9'],
  );
});

test('one taken out of the workspace while their change of a role is on its way is refused', async () => {
  const dana = await danasClient('read', { dana: { role: 'R-5', access: { projects: 'all' } } });
  const roles = { do: ['see', 'create'], whose: 'all' } as const;
  dana.members.held.push(makeOwnRole({ id: 'R-5', name: 'Keeper', can: { roles, plan: SEEN } }));
  const change = dana.members.roles.change.bind(dana.members.roles);
  Object.assign(dana.members.roles, {
    change: async (...asked: Parameters<typeof change>) => {
      await dana.setDana({ role: 'R-5', state: 'left' });
      return change(...asked);
    },
  });
  const [status] = await sent(dana, '/api/workspace/roles', makeSave());
  assert.deepEqual([status, dana.members.held.length], [403, 1]);
});

test('a copy without sign-in has no roles to change', async () => {
  const app = await namedCopyApp(await openKeptCopy());
  const answer = await app.fetch(posted('/api/workspace/roles', makeSave()));
  assert.deepEqual(await read(answer), [404, { error: 'Not Found' }]);
});

test('AC4: a ready role brought back is answered as it comes, and a removed one as it was', async () => {
  const dana = await asOwner();
  dana.members.held.push(makeOwnRole(), makeOwnRole({ id: 'member', name: null, can: { plan: SEEN } }));
  const ready = { id: 'member', can: { plan: SEEN } };
  const back = await sent(dana, '/api/workspace/roles', makeSave(ready, { action: 'role.back', seen: ready }));
  const gone = await sent(dana, '/api/workspace/roles', edited({}, { action: 'role.remove', to: null }));
  assert.partialDeepStrictEqual(
    [back, gone],
    [
      [200, { role: { id: 'member' } }],
      [200, { role: makeOwnRole() }],
    ],
  );
  assert.deepEqual([JSON.stringify(back).includes('"name"'), dana.members.held], [false, []]);
});

test('AC7: the route is open to one who may do anything with the roles, and to nobody else', async () => {
  const others = EVERYTHING.filter((tick) => !['roles.create', 'roles.change', 'roles.delete'].includes(tick));
  assert.deepEqual(
    [
      await answeredOnPage(others, ['/api/workspace/roles', makeSave()]),
      await answeredOnPage(EVERYTHING, ['/api/workspace/roles', makeSave()]),
    ],
    [[403, 'You may not edit the roles of this workspace'], 'done'],
  );
});

/** Omar saved with this role on the site, as the page sends him. */
function makeGiven(role: string, over: Partial<WorkspaceMember> = {}): object {
  return { member: makeSeat('omar', { role, access: { projects: ['site'] }, state: 'invited', ...over }), note: '' };
}

test('a member is given and invited with any role the workspace has, and told by it', async () => {
  const dana = await asOwner();
  dana.members.held.push(makeOwnRole({ client: true, from: 'client', can: {} }));
  const [status, body] = await sent(dana, '/api/members', makeGiven('R-1'), 'PUT');
  assert.partialDeepStrictEqual(
    [status, body],
    [
      200,
      {
        members: [
          { role: 'owner', word: 'owner' },
          { role: 'R-1', word: 'client', roles: [{ role: 'R-1', projects: ['site'] }], except: [] },
        ],
        roles: [{ id: 'R-1', client: true }],
      },
    ],
  );
  assert.deepEqual(
    [
      (await sent(dana, '/api/members', makeGiven('R-9'), 'PUT'))[0],
      (await sent(dana, '/api/members', makeGiven('owner'), 'PUT'))[0],
    ],
    [403, 403],
  );
});

test('somebody is invited with any role the workspace has, and with none it does not have', async () => {
  const dana = await asOwner();
  dana.members.held.push(makeOwnRole());
  const invited = async (role: string): Promise<number> =>
    (await sent(dana, '/api/invitations', makeInvitee({ given: { role, access: { projects: ['site'] } } })))[0];
  assert.deepEqual([await invited('R-9'), await invited('R-1')], [403, 201]);
});

test('the session tells one their own roles, and of the workspace’s roles only theirs', async () => {
  const dana = await danasClient('read', { dana: { role: 'R-1', access: { projects: ['site'] } } });
  dana.members.held.push(makeOwnRole(), makeOwnRole({ id: 'R-2', name: 'Guest' }));
  const given = { word: 'member', roles: [{ role: 'R-1', projects: ['site'] }], except: [] };
  assert.partialDeepStrictEqual(await got(dana, '/api/session'), {
    person: { rights: { role: 'R-1', state: 'active', ...given }, roles: [makeOwnRole()] },
  });
  assert.equal(JSON.stringify(await got(dana, '/api/session')).includes('R-2'), false);
});
