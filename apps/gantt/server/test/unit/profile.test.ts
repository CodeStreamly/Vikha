// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person chose to be known by, put on the people of the chart (#393, #434): the name with its first letters, the
 * photo by its address, whose choice counts, and nobody's photo for who reads the people as text.
 */
import assert from 'node:assert/strict';
import type { GanttPerson } from '@vikha/domain';
import { test } from 'vitest';
import { profilesOnChart, shownAddress, withoutPicture, withProfiles, type Profile } from '../../src/domain/profile.ts';
import type { Team } from '../../src/domain/team.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { makeProfile } from '../profiles.ts';

/** Dana of the chart, as the tracker names them. */
const DANA = { id: 'dev-1', name: 'Dana', short: 'D', norm: 40 };

/** A team where Dana's address is known. */
const TEAM: Team = { timezone: 'Europe/Kyiv', members: [makeMember({ name: 'Dana', email: makeEmail() })] };

/** Dana as this choice shows them. */
function danaAs(over: Partial<Profile>): unknown {
  return withProfiles([DANA], new Map([['dev-1', makeProfile(over)]]))[0];
}

test('AC4, #265 AC6: the name they chose stands in place of the tracker’s, with its own first letters, said to be theirs', () => {
  const chosen = { ...DANA, name: 'Dana Rivers', short: 'DR', named: 'person' };
  assert.deepEqual(danaAs({ name: 'Dana Rivers' }), chosen);
});

test('#265 AC6: the tracker’s name is not said to be theirs, one who chose only a photo too', () => {
  const seen = [danaAs({}), danaAs({ picture: { version: 'v1' } })];
  assert.deepEqual(seen, [DANA, { ...DANA, picture: '/api/people/dev-1/picture?v=v1' }]);
});

test('AC4: a photo is shown by its address with its version, one taken away as none, one never chosen not at all', () => {
  const [own, none, account] = [danaAs({ picture: { version: 'v1' } }), danaAs({ picture: 'none' }), danaAs({})];
  assert.deepEqual(
    [own, none, account],
    [{ ...DANA, picture: '/api/people/dev-1/picture?v=v1' }, { ...DANA, picture: null }, DANA],
  );
});

test('until they choose, the account’s photo is shown; their own and none both win over it', () => {
  const account = 'https://photos.example/dana.png';
  const shown = [
    danaAs({ account }),
    danaAs({ account, picture: 'none' }),
    danaAs({ account, picture: { version: 'v1' } }),
  ];
  assert.deepEqual(shown, [
    { ...DANA, picture: account },
    { ...DANA, picture: null },
    { ...DANA, picture: '/api/people/dev-1/picture?v=v1' },
  ]);
});

test('only an https address of a sane length is an account’s photo', () => {
  const long = `https://photos.example/${'a'.repeat(2025)}`;
  const given = [
    'https://photos.example/a.png',
    long,
    `${long}a`,
    'http://photos.example/a.png',
    'data:image/png;base64,',
    null,
  ];
  assert.deepEqual(given.map(shownAddress), [given[0], long, null, null, null, null]);
});

test('a person who chose nothing stays as they are', () => {
  assert.deepEqual(withProfiles([DANA], new Map()), [DANA]);
});

test('the address of a photo holds any id of the chart', () => {
  const odd = { ...DANA, id: 'a/b?c' };
  const [shown] = withProfiles([odd], new Map([['a/b?c', makeProfile({ picture: { version: 'v1' } })]]));
  assert.equal(shown?.picture, '/api/people/a%2Fb%3Fc/picture?v=v1');
});

test('a choice is put on the person the team gives the address, and one nobody has on the chart is left out', () => {
  const kept = [makeProfile({ name: 'Dana R' }), makeProfile({ email: makeEmail('stranger'), name: 'Stranger' })];
  const chosen = profilesOnChart(kept, { settings: {}, team: TEAM });
  assert.deepEqual([...chosen], [['dev-1', kept[0]]]);
});

test('the choice of the address the team gives counts over one who only said they are that person, in either order', () => {
  const said = makeProfile({ email: makeEmail('other'), name: 'Other' });
  const own = makeProfile({ name: 'Dana R' });
  const on = { settings: { matches: { [makeEmail('other')]: 'dev-1' } }, team: TEAM };
  const names = [
    [said, own],
    [own, said],
  ].map((kept) => profilesOnChart(kept, on).get('dev-1')?.name);
  assert.deepEqual(names, ['Dana R', 'Dana R']);
});

test('who reads the people as text gets nobody’s photo, and not who chose a name', () => {
  const people: GanttPerson[] = [
    { ...DANA, picture: '/x' },
    { ...DANA, picture: null },
    { ...DANA, named: 'person' },
  ];
  assert.deepEqual(people.map(withoutPicture), [DANA, DANA, DANA]);
});
