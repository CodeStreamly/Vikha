// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Members with no card on the team, on the page: a change of one goes to the server by their address, and the person
 * looking is always found by GanttApp as themselves, on the team or off it, never as somebody else off it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceMember as ServerMember } from '@vikha/domain';
import { MembersKeeper } from '../../../src/application/members.ts';
import type { MembersStore } from '../../../src/application/ports.ts';
import { makeEmail } from '../../fixtures.ts';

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
    list: () => Promise.resolve(listed),
    save: (member) => {
      sent.push(member);
      return Promise.resolve(after);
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
  const rows = await new MembersKeeper(makeStore(listed), viewer).read();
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
  const keeper = new MembersKeeper(store);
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
  const keeper = new MembersKeeper(makeStore([makeOmar()], [onTeam]));
  await keeper.read();
  const row = { person: null, email: makeEmail('omar'), role: 'finance', state: 'active' } as const;
  const saved = await keeper.save(row, CHANGE);
  const next = await new MembersKeeper(makeStore([onTeam])).read();
  assert.deepEqual(
    [saved, next],
    [{ ...row, access: {} }, [{ person: 'dev-7', role: 'finance', access: {}, state: 'active' }]],
  );
});

void test('AC2: one off the team looking is the first off it, as GanttApp knows them by nobody', async () => {
  assert.deepEqual(await rowsFor({ email: makeEmail('Omar'), member: null }, [makeDana(), makeLina(), makeOmar()]), [
    OMARS,
    DANAS,
    LINAS,
  ]);
});

void test('AC2: one off the team who said who they are in the tracker has their own rights under that person', async () => {
  const viewer = { email: makeEmail('omar'), member: 'dev-1' };
  assert.deepEqual(await rowsFor(viewer, [makeDana(), makeLina(), makeOmar()]), [
    ['dev-1', undefined, 'finance'],
    LINAS,
  ]);
});

void test('AC3: one whose card came after they opened the page stays who the page knows them as', async () => {
  const listed = [makeLina(), makeOmar({ person: 'dev-7' })];
  assert.deepEqual(await rowsFor({ email: makeEmail('omar'), member: null }, listed), [OMARS, LINAS]);
});

void test('one on the team looking sees everyone in the server’s order', async () => {
  const listed = [makeOmar(), makeDana(), makeLina()];
  assert.deepEqual(await rowsFor({ email: makeEmail(), member: 'dev-1' }, listed), [OMARS, DANAS, LINAS]);
});

void test('one with no address of their own is never taken for another off the team', async () => {
  const listed = [makeDana(), makeOmar()];
  assert.deepEqual(
    [await rowsFor({ email: null, member: null }, listed), await rowsFor({ email: null, member: 'dev-1' }, listed)],
    [[DANAS], [DANAS, OMARS]],
  );
});
