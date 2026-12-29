// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Members with no card on the team, on the page: a change of one goes to the server by their address, and the person
 * looking is handed to GanttApp by a row of their own, on the team or off it, and listed as who the page knows them as.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember as ServerMember } from '@vikha/domain';
import { MembersKeeper, ownRow } from '../../../src/application/members.ts';
import type { MembersStore } from '../../../src/application/teamPorts.ts';
import { makeEmail } from '../../fixtures.ts';
import { asTold } from '../../inviting.ts';
import { makeRights } from '../../signingIn.ts';

/** Omar on no card of the team, finance, as the server sends him. */
function makeOmar(over: Partial<ServerMember> = {}): ServerMember {
  return { email: makeEmail('omar'), person: null, role: 'finance', access: {}, state: 'active', ...over };
}

/** Lina on no card of the team, a client. */
function makeLina(): ServerMember {
  return makeOmar({ email: makeEmail('lina'), role: 'client' });
}

/** Dana, on the team as `dev-1`. */
function makeDana(over: Partial<ServerMember> = {}): ServerMember {
  return makeOmar({ email: makeEmail(), person: 'dev-1', role: 'member', ...over });
}

/** A store listing these members, answering every save with `after`, and what was sent to it. */
function makeStore(listed: ServerMember[], after = listed): MembersStore & { readonly sent: ServerMember[] } {
  const sent: ServerMember[] = [];
  return {
    sent,
    list: () => Promise.resolve({ members: listed }),
    save: (member) => {
      sent.push(member);
      return Promise.resolve({ members: after });
    },
  };
}

/** A change as GanttApp reports it. */
const CHANGE = { action: 'member.edit', comment: '', summary: 'Omar' } as const;

/** Who each row the viewer is shown stands for, with their role: the place on the team, or the address. */
async function rowsFor(
  viewer: { readonly email: string | null; readonly member: string | null },
  listed: ServerMember[],
): Promise<(string | undefined)[][]> {
  const rows = await new MembersKeeper(makeStore(listed), asTold, viewer).read();
  return rows.map(({ person, email, role }) => [person ?? 'off the team', email, role]);
}

/** The rows of Dana, on the team, and of Omar and Lina, off it. */
const [DANAS, OMARS, LINAS] = [
  ['dev-1', undefined, 'member'],
  ['off the team', makeEmail('omar'), 'finance'],
  ['off the team', makeEmail('lina'), 'client'],
];

void test('AC2: a change of one off the team is sent for their address, whatever its case, and answered under it', async () => {
  const kept = makeOmar({ role: 'client', access: { projects: ['site'] } });
  const store = makeStore([makeLina(), makeOmar()], [makeLina(), kept]);
  const keeper = new MembersKeeper(store, asTold);
  await keeper.read();
  const asked = { person: null, email: makeEmail('Omar'), role: 'client', state: 'active' } as const;
  const saved = await keeper.save({ ...asked, access: { projects: ['site'] } }, CHANGE);
  assert.deepEqual(
    [store.sent, saved],
    [
      [kept],
      { person: null, email: makeEmail('omar'), role: 'client', access: { projects: ['site'] }, state: 'active' },
    ],
  );
});

void test('AC3: a save answered once the card is on the team keeps the row it was made on; the next read names it', async () => {
  const onTeam = makeOmar({ person: 'dev-7' });
  const keeper = new MembersKeeper(makeStore([makeOmar()], [onTeam]), asTold);
  await keeper.read();
  const row = { person: null, email: makeEmail('omar'), role: 'finance', state: 'active' } as const;
  const saved = await keeper.save(row, CHANGE);
  const next = await new MembersKeeper(makeStore([onTeam]), asTold).read();
  assert.deepEqual(
    [saved, next],
    [{ ...row, access: {} }, [{ person: 'dev-7', role: 'finance', access: {}, state: 'active' }]],
  );
});

void test('AC2: one off the team who said who they are in the tracker is listed under that person, who alone leaves', async () => {
  const viewer = { email: makeEmail('Omar'), member: 'dev-1' };
  const nadia = makeDana({ email: makeEmail('nadia'), person: 'dev-2' });
  assert.deepEqual(await rowsFor(viewer, [makeDana(), nadia, makeLina(), makeOmar()]), [
    ['dev-2', undefined, 'member'],
    LINAS,
    ['dev-1', undefined, 'finance'],
  ]);
});

void test('AC3: one whose card came after they opened the page stays who the page knows them as', async () => {
  const listed = [makeLina(), makeOmar({ person: 'dev-7' })];
  assert.deepEqual(await rowsFor({ email: makeEmail('omar'), member: null }, listed), [LINAS, OMARS]);
});

void test('whoever looks, on the team, off it or with no address, sees everyone in the server’s order', async () => {
  const dana = makeDana();
  const listed = [makeOmar(), dana, makeLina()];
  const lookers = [
    { email: dana.email, member: 'dev-1' },
    { email: makeEmail('omar'), member: null },
    { email: null, member: null },
  ];
  const everyone = [OMARS, DANAS, LINAS];
  assert.deepEqual(await Promise.all(lookers.map((looker) => rowsFor(looker, listed))), [everyone, everyone, everyone]);
});

void test('#457: one’s own row is under their place on the team or their address, with none, and none without rights', () => {
  const rights = makeRights({ role: 'finance', access: { areas: { people: 'none' }, projects: ['site'] } });
  const access = { areas: { people: 'none' }, projects: ['site'] };
  const row = { person: null, role: 'finance', access, state: 'active' };
  assert.deepEqual(
    [
      ownRow({ email: makeEmail('omar'), member: null, rights }),
      ownRow({ email: makeEmail('omar'), member: 'dev-7', rights }),
      ownRow({ email: null, member: null, rights }),
      ownRow({ email: makeEmail('omar'), member: null, rights: null }),
    ],
    [{ ...row, email: makeEmail('omar') }, { ...row, person: 'dev-7' }, row, null],
  );
});
