// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace for the first person into an empty copy: the seed's team with them in it, as its owner,
 * connected to nothing.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DEMO_NAME, demoDraft, demoTeam } from '../../src/domain/demo.ts';
import { makeNewcomer, makeSeedTeam } from '../copying.ts';
import { makeTeamToml } from '../workspaces.ts';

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

test('the demo is named Demo, owned by the newcomer, made as a demo on its day, and connects to no tracker or calendar', () => {
  const draft = demoDraft({}, makeNewcomer({ email: 'Pat@Acme.example' }), { made: '2026-12-18', seat: 'pm-1' });
  assert.deepEqual(draft, {
    name: 'Demo',
    settings: {
      tracker: { site: '', project: '', email: '', prioritiesPage: '' },
      timeOff: { calendarId: '' },
      team: { person: [{ name: 'Pat Lee', account: 'person-7', email: 'pat@acme.example' }] },
      origin: 'demo',
      owner: 'pat@acme.example',
      madeOn: '2026-12-18',
    },
    secrets: { trackerToken: '', timeOffAddress: '' },
  });
  assert.equal(DEMO_NAME, 'Demo');
});
