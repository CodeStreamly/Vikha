// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What was opened by hand beside a ready role, once its person is given a role of the workspace's own. */
import assert from 'node:assert/strict';
import { gives, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { changeMember, inviteMember, type Judging } from '../../src/domain/seatChanges.ts';
import { makeJudging, makeOwnRole, makeSeat } from '../changingRoles.ts';
import { makeEmail } from '../factories.ts';

/** Money opened to be seen, on the site. */
const PAID = { projects: ['site'], areas: { money: 'view' } } as const;

/** Omar, a member who sees the money of the site by hand. */
const OMAR = makeSeat('omar', { access: PAID });

/** Omar as he is sent with a role of the workspace's own, what was set by hand as it was. */
const SENT: WorkspaceMember = { ...OMAR, role: 'R-1' };

/** The refusal of an area there is nowhere to keep. */
const NOWHERE = 'Vikha does not keep an area opened by hand beside a role of the workspace’s own yet';

/** Nadia's workspace with a role of its own, and these seats. */
function makeSpace(...seats: WorkspaceMember[]): Judging {
  return makeJudging([makeOwnRole(), makeOwnRole({ id: 'R-2', name: 'Second' })], seats);
}

/** Omar's seat once Nadia, the owner, sends him so; the refusal when there is one. */
function savedAs(was: WorkspaceMember | null, sent: WorkspaceMember): unknown {
  try {
    return changeMember(makeSpace(...(was === null ? [] : [was])), makeEmail('nadia'), sent);
  } catch (error: unknown) {
    return error instanceof Error ? error.message : error;
  }
}

test('what an area opened by hand stays as an exception beside a role of the workspace’s own', () => {
  const see = { do: ['see'], whose: 'projects' };
  assert.deepEqual(savedAs(OMAR, SENT), {
    ...SENT,
    access: { projects: ['site'], except: [{ projects: 'all', can: { payments: see, costs: see, contracts: see } }] },
  });
});

test('what was opened by hand to somebody on no project of their own to name is kept so, with none named', () => {
  const [was, see] = [makeSeat('omar', { access: { areas: PAID.areas } }), { do: ['see'], whose: 'projects' }];
  assert.deepEqual(savedAs(was, { ...was, role: 'R-1' }), {
    ...{ ...was, role: 'R-1' },
    access: { except: [{ projects: 'all', can: { payments: see, costs: see, contracts: see } }] },
  });
});

test('so its person sees the money on their project as before', () => {
  const judging = makeSpace(OMAR);
  const kept = changeMember(judging, makeEmail('nadia'), SENT);
  const seen = [OMAR, kept].map(
    (member) => gives(judging.space, member, { kind: 'payments', act: 'see', project: 'site' }).length,
  );
  assert.deepEqual(seen, [1, 1]);
});

test('an exception that stood stays beside those the areas become, and one taken away goes', () => {
  const stood = { projects: ['site'], can: { risks: { do: [], whose: 'projects' } } } as const;
  const access = { ...PAID, except: [stood] };
  const saved = savedAs({ ...OMAR, access }, { ...SENT, access });
  assert.partialDeepStrictEqual(saved, { access: { except: [{ projects: 'all' }, stood] } });
  const without = savedAs({ ...OMAR, access }, SENT);
  assert.deepEqual(without, savedAs(OMAR, SENT));
});

test('an area only closed by hand, and one beside a ready role, stay as they are set', () => {
  const shut = { projects: ['site'], areas: { log: 'none' } } as const;
  const saved = [
    savedAs({ ...OMAR, access: shut }, { ...SENT, access: shut }),
    savedAs(OMAR, { ...OMAR, role: 'finance' }),
    savedAs(OMAR, { ...SENT, access: { projects: ['site'] } }),
    savedAs(SENT, { ...SENT, state: 'left' }),
  ];
  assert.deepEqual(saved, [
    { ...SENT, access: shut },
    { ...OMAR, role: 'finance' },
    { ...SENT, access: { projects: ['site'] } },
    { ...SENT, state: 'left' },
  ]);
});

test('an area newly opened beside a role of the workspace’s own is refused, never kept and left out', () => {
  const wider = { ...PAID, areas: { money: 'edit' } } as const;
  assert.deepEqual(
    [
      savedAs(null, SENT),
      savedAs(OMAR, { ...SENT, access: wider }),
      savedAs(SENT, { ...SENT, access: wider }),
      savedAs(SENT, { ...SENT, role: 'R-2' }),
    ],
    [NOWHERE, NOWHERE, NOWHERE, NOWHERE],
  );
});

test('an invitation keeps what is set by hand in the same way', () => {
  const waiting = { ...OMAR, state: 'invited' } as const;
  const [judging, sent] = [makeSpace(waiting), { ...SENT, state: 'invited' } as const];
  const { access } = inviteMember(judging, makeEmail('nadia'), sent);
  assert.deepEqual([access.areas, access.except?.length], [undefined, 1]);
  assert.throws(() => inviteMember(makeSpace(), makeEmail('nadia'), sent), { message: NOWHERE });
});
