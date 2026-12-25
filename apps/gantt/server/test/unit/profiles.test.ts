// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names and photos people chose, as the plan and their readers get them (#393, #434): on the next plan with no
 * second build, taken back without a trace, each photo by the person of the chart.
 */
import assert from 'node:assert/strict';
import type { GanttPerson } from '@vikha/domain';
import { test } from 'vitest';
import type { AuthoredCopy } from '../../src/application/author.ts';
import { NotThemselvesError, photoOfEntered, ProfilesService } from '../../src/application/profiles.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makePicture, makeProfile, MemoryProfiles, profilesOver } from '../profiles.ts';
import { MemoryPayments } from '../support.ts';

/** The plans of the fixtures with what people chose put in, and how Dana is on the last one. */
function planned(): { readonly profiles: ProfilesService; readonly dana: () => Promise<GanttPerson | undefined> } {
  const profiles = profilesOver(new MemoryProfiles());
  const plans = new PlanService({ ...makePlanSources(new MemoryPayments()), profiles });
  return { profiles, dana: async () => (await plans.last()).plan.people.find(({ id }) => id === 'dev-1') };
}

test('AC4: a name and a photo kept are on the next plan, whatever case the address is in', async () => {
  const { profiles, dana } = planned();
  const before = await dana();
  await profiles.keep(makeEmail().toUpperCase(), { name: 'Dana Rivers' });
  await profiles.keep(makeEmail(), { picture: makePicture('a') });
  const shown = { name: 'Dana Rivers', short: 'DR', named: 'person', picture: '/api/people/dev-1/picture?v=a' };
  assert.deepEqual([before?.name, await dana()], ['Dana Developer', { ...before, ...shown }]);
});

test('AC6: a photo taken away is told as none, and one left to the account again as never chosen', async () => {
  const { profiles, dana } = planned();
  const before = await dana();
  await profiles.keep(makeEmail(), { picture: makePicture() });
  await dana();
  await profiles.keep(makeEmail(), { picture: 'none' });
  const none = await dana();
  await profiles.keep(makeEmail(), { picture: 'account' });
  assert.deepEqual([none, await dana()], [{ ...before, picture: null }, before]);
});

test('the photo is given by the person of the chart: their own, none taken away, none for one who chose nothing', async () => {
  const store = new MemoryProfiles();
  const profiles = profilesOver(store);
  await profiles.keep(makeEmail(), { picture: makePicture('a', 'image/webp') });
  const own = await profiles.pictureOf('dev-1');
  await profiles.keep(makeEmail(), { picture: 'none' });
  assert.deepEqual(
    [own, await profiles.pictureOf('dev-1'), await profiles.pictureOf('pm-1')],
    [{ ...makePicture('a', 'image/webp'), version: 'a' }, null, null],
  );
});

test('the account’s photo is on the next plan once the person came in, follows the account, and is kept only when it changed', async () => {
  const store = new MemoryProfiles();
  const profiles = profilesOver(store);
  const [first, second] = ['https://photos.example/1.png', 'https://photos.example/2.png'];
  const shown: unknown[] = [];
  for (const photo of [null, first, first, second, null]) {
    const before = store.kept.get(makeEmail());
    await profiles.cameIn(makeEmail().toUpperCase(), photo);
    const now = store.kept.get(makeEmail());
    shown.push([now?.profile.account ?? null, now !== before]);
  }
  assert.deepEqual(shown, [
    [null, false],
    [first, true],
    [first, false],
    [second, true],
    [null, true],
  ]);
});

test('one who said who they are in the tracker is known by their choice', async () => {
  const email = makeEmail('pat');
  const profiles = profilesOver(new MemoryProfiles(makeProfile({ email, name: 'Pat M' })), { [email]: 'pm-1' });
  assert.equal((await profiles.chosen()).get('pm-1')?.name, 'Pat M');
});

test('the team is not read while nobody chose anything', async () => {
  const team = { read: () => Promise.reject(new Error('read')) };
  const profiles = new ProfilesService({ store: new MemoryProfiles(), team, settings: {} });
  assert.equal((await profiles.chosen()).size, 0);
});

test('one account’s photo is kept also when a teammate’s account has the same one', async () => {
  const [account, pat] = ['https://photos.example/team.png', makeEmail('pat')];
  const store = new MemoryProfiles(makeProfile({ account }));
  await profilesOver(store).cameIn(pat, account);
  assert.deepEqual(await store.all(), [makeProfile({ account }), makeProfile({ email: pat, account })]);
});

/** What is kept once Dana came with this address, vouched for or not, into a copy that holds a workspace or none. */
async function keptOfEntered(emailVerified: boolean, isHeld: boolean): Promise<unknown> {
  const store = new MemoryProfiles();
  const held = isHeld ? makeKeptWorkspace() : null;
  const copy: AuthoredCopy = { held: () => held, team: () => Promise.resolve(teamFrom(makeSeedTeam())) };
  const person = { email: makeEmail(), picture: 'https://photos.example/dana.png', emailVerified };
  await photoOfEntered({ copy, profiles: profilesOver(store) }, person);
  return (await store.all()).map(({ email }) => email);
}

test('the account’s photo is kept only for an address the account vouches for, in a copy that holds a workspace', async () => {
  assert.deepEqual(
    [await keptOfEntered(true, true), await keptOfEntered(false, true), await keptOfEntered(true, false)],
    [[makeEmail()], [], []],
  );
});

test('the refusal to change another’s profile is told by its own name', () => {
  assert.equal(new NotThemselvesError('Not theirs').name, 'NotThemselvesError');
});
