// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings' entries of a person off the team's list, read and saved: by one who is not sent their records,
 * and by that person.
 *
 * @remarks
 * Dana (`dev-1`) is a member of a team with Pat (`pm-1`). Lee (`dev-9`) holds an invoice task of the site; Omar owns
 * the workspace and said he is the tracker's `omar`, whom no task names. Lee said who they are there too.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, Settings } from '@vikha/domain';
import { test } from 'vitest';
import type { Asker } from '../../src/application/author.ts';
import { keepSettings, readSettings, type SettingsSources } from '../../src/application/sharedSettings.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemorySettings } from '../memorySettings.ts';
import { makeApproved, makeMemberAccess, makePeoplePlan } from '../namedPeople.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { makeRights, rightsTo } from '../rights.ts';
import { askerWith } from '../savers.ts';

/** Settings with this person's hours a month, them first in the order and switched off. */
function makeEntriesOf(person: string): Settings {
  return { people: { [person]: { hours: 80 } }, peopleOrder: [person, 'dev-1', 'pm-1'], hiddenPeople: [person] };
}

/** Settings with an entry of nobody. */
const CLEARED: Settings = { people: {}, peopleOrder: [], hiddenPeople: [] };

/** These settings kept over this plan, in Omar's workspace. */
async function makeSources(kept: Settings, plan: GanttPlan): Promise<SettingsSources> {
  const team = makeSeedTeam();
  const matches = { [makeEmail('omar')]: 'omar', [makeEmail('lee')]: 'dev-9' };
  const held = makeKeptWorkspace({
    settings: { ...makeWorkspaceSettings({ team, owner: makeEmail('omar') }), matches },
  });
  const settings = new MemorySettings();
  await settings.keep(JSON.stringify(kept), null);
  return {
    settings,
    plans: { last: () => Promise.resolve({ plan, notes: [] }) },
    copy: { held: () => held, team: () => Promise.resolve(teamFrom(team)) },
  };
}

/** What the asker reads, and what is kept once they save these settings, or just what they read. */
async function savedBy(sources: SettingsSources, asker: Asker, sent?: Settings): Promise<(Settings | undefined)[]> {
  const one = askerWith(asker.rights, asker.email);
  const shown = (await readSettings(sources, one))?.settings;
  await keepSettings(sources, one, { settings: sent ?? shown ?? {}, seen: 1 });
  return [shown, (await sources.settings.read())?.settings];
}

test.each([
  ['known from an invoice task alone', makePeoplePlan()],
  ['on the plan by name', makePeoplePlan({ timeOff: [makeApproved('pm-1', 'dev-9')] })],
])(
  'without the money area one who sees every project neither reads nor changes the entries of one %s',
  async (_who, plan) => {
    const dana = { rights: rightsTo(makeMemberAccess('all', { settings: 'edit' }), 'dev-1'), email: makeEmail() };
    assert.deepEqual(await savedBy(await makeSources(makeEntriesOf('dev-9'), plan), dana, CLEARED), [
      { people: {}, peopleOrder: ['dev-1', 'pm-1'], hiddenPeople: [] },
      { ...makeEntriesOf('dev-9'), peopleOrder: ['dev-9'] },
    ]);
  },
);

test('an owner off the team’s list reads their own entries, and a save of just what they read changes nothing', async () => {
  const omar = { rights: makeRights({ role: 'owner', person: 'omar' }), email: makeEmail('omar') };
  const kept = makeEntriesOf('omar');
  assert.deepEqual(await savedBy(await makeSources(kept, makePeoplePlan()), omar), [kept, kept]);
});

test('one limited to some projects reads no entry of one no task names, and their save leaves them as kept', async () => {
  const dana = {
    rights: makeRights({ projects: ['site'], person: 'dev-1', areas: { settings: 'edit' } }),
    email: makeEmail(),
  };
  assert.deepEqual(await savedBy(await makeSources(makeEntriesOf('omar'), makePeoplePlan()), dana, CLEARED), [
    { people: {}, peopleOrder: ['dev-1'], hiddenPeople: [] },
    { ...makeEntriesOf('omar'), peopleOrder: ['omar', 'pm-1'] },
  ]);
});
