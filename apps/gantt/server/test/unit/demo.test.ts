// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace for whoever starts from the example: the seed's team with them in it, as its owner,
 * connected to nothing; whether it is behind today; its team's time off moved on with the studio's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { behindDay, DEMO_NAME, demoCaughtUp, demoDraft, demoTeam, withTimeOff } from '../../src/domain/demo.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam } from '../copying.ts';
import { makeTeamToml, makeWorkspaceSettings } from '../workspaces.ts';

test("a newcomer whose email is a seed person's, whatever its case, is that person: the team is the seed's", () => {
  const seed = makeSeedTeam();
  assert.equal(demoTeam(seed, makeNewcomer({ email: 'DANA@acme.example' }), 'pm-1'), seed);
});

test("a newcomer takes the PM's seat: their name and email on the PM's id, the rest of the team as it was", () => {
  assert.deepEqual(demoTeam(makeSeedTeam(), makeNewcomer({ email: 'Lee@Acme.example' }), 'pm-1').person, [
    makeSeedTeam().person?.[0],
    { name: 'Pat Lee', account: 'pm-1', email: 'lee@acme.example' },
  ]);
});

test("a newcomer called by their address takes the PM's seat under what stands before its @", () => {
  const { email } = makeNewcomer();
  const [, seat] = demoTeam(makeSeedTeam(), makeNewcomer({ name: email }), 'pm-1').person ?? [];
  assert.equal(seat?.name, 'pat');
});

test('a newcomer into a seed with no such seat joins its team under their own name, email and id', () => {
  assert.deepEqual(demoTeam(makeTeamToml(), makeNewcomer({ email: 'Pat@Acme.example' }), 'pm-1').person, [
    { name: 'Dana', account: 'dev-1', week_hours: 30, aliases: [], away: [] },
    { name: 'Pat Lee', account: 'person-7', email: 'pat@acme.example' },
  ]);
});

test('a seed with nobody in it gets the newcomer alone', () => {
  assert.deepEqual(demoTeam({ timezone: 'Europe/Lisbon' }, makeNewcomer(), 'pm-1'), {
    timezone: 'Europe/Lisbon',
    person: [{ name: 'Pat Lee', account: 'person-7', email: 'pat@acme.example' }],
  });
});

test('the demo is named as asked, Demo when nobody named it, owned by the newcomer, made as a demo on its day, and connects to no tracker or calendar', () => {
  const start = { name: 'Lumen Works', made: '2026-12-18', seat: 'pm-1' };
  const draft = demoDraft({}, makeNewcomer({ email: 'Pat@Acme.example' }), start);
  assert.deepEqual(draft, {
    name: 'Lumen Works',
    settings: {
      tracker: { site: '', projects: [], email: '', prioritiesPage: '' },
      timeOff: { calendarId: '' },
      team: { person: [{ name: 'Pat Lee', account: 'person-7', email: 'pat@acme.example' }] },
      origin: 'demo',
      owner: 'pat@acme.example',
      madeOn: '2026-12-18',
      caughtUpTo: '2026-12-18',
    },
    secrets: { trackerToken: '', timeOffAddress: '' },
  });
  assert.equal(DEMO_NAME, 'Demo');
});

test('only a demo caught up to a day before today is behind, and by that day', () => {
  const demo = makeWorkspaceSettings({ origin: 'demo', caughtUpTo: '2026-12-18' });
  const cases = [
    behindDay(demo, '2026-12-19'),
    behindDay(demo, '2027-06-30'),
    behindDay(demo, '2026-12-18'),
    behindDay(demo, '2026-12-17'),
    behindDay(makeWorkspaceSettings({ origin: 'demo' }), '2026-12-19'),
    behindDay(makeWorkspaceSettings({ origin: 'environment', caughtUpTo: '2026-12-18' }), '2026-12-19'),
    behindDay(makeWorkspaceSettings({ caughtUpTo: '2026-12-18' }), '2026-12-19'),
    behindDay(undefined, '2026-12-19'),
  ];
  assert.deepEqual(cases, ['2026-12-18', '2026-12-18', null, null, null, null, null, null]);
});

test("the team's time off moves on with the studio's, person by person; the newcomer in the seat keeps their name", () => {
  const held = {
    timezone: 'Europe/Lisbon',
    person: [
      { name: 'Pat Lee', account: 'pm-1', email: makeNewcomer().email, away: ['2026-12-21..2026-12-24'] },
      { name: 'Dana', account: 'dev-1', away: ['2026-12-21..2026-12-24'] },
      { name: 'Omar', account: 'dev-9' },
    ],
  };
  const studio = makeTeamToml({
    person: [
      { name: 'Pat Morgan', account: 'pm-1', away: ['2026-12-21..2026-12-24', '2027-04-05..2027-04-09'] },
      { name: 'Dana', account: 'dev-1', away: [] },
    ],
  });
  assert.deepEqual(withTimeOff(held, studio).person, [
    {
      name: 'Pat Lee',
      account: 'pm-1',
      email: 'pat@acme.example',
      away: ['2026-12-21..2026-12-24', '2027-04-05..2027-04-09'],
    },
    { name: 'Dana', account: 'dev-1', away: [] },
    { name: 'Omar', account: 'dev-9', away: undefined },
  ]);
});

test('a team with nobody in it stays with nobody, and a studio with nobody takes no time off away', () => {
  assert.deepEqual(
    [withTimeOff({ timezone: 'UTC' }, makeTeamToml()), withTimeOff(makeTeamToml(), { timezone: 'UTC' }).person],
    [
      { timezone: 'UTC', person: [] },
      [{ name: 'Dana', account: 'dev-1', week_hours: 30, aliases: [], away: undefined }],
    ],
  );
});

test('a demo is caught up once: whoever comes second to the same day finds nothing to do', () => {
  const demo = makeKeptWorkspace({ settings: makeWorkspaceSettings({ origin: 'demo', caughtUpTo: '2026-12-18' }) });
  const first = demoCaughtUp(demo, makeTeamToml(), '2026-12-21');
  assert.equal(first?.settings.caughtUpTo, '2026-12-21');
  assert.equal(demoCaughtUp(first, makeTeamToml(), '2026-12-21'), null);
});

test('a demo kept with no team is caught up with nobody in it, the rest of it as it was', () => {
  const settings = makeWorkspaceSettings({ origin: 'demo', caughtUpTo: '2026-12-18' });
  const demo = makeKeptWorkspace({ name: 'Lumen Works', settings });
  assert.deepEqual(demoCaughtUp(demo, makeTeamToml(), '2026-12-21'), {
    ...demo,
    settings: { ...settings, team: { person: [] }, caughtUpTo: '2026-12-21' },
  });
});
