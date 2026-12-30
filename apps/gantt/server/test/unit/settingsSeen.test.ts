// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The settings one person sees and saves: the entries of their projects and people alone, everyone's other settings
 * whole; what they do not see stays as it was kept, neither lost by their save nor set by it, and an automation for
 * every project is changed only by one who sees them all.
 */
import assert from 'node:assert/strict';
import type { Settings, SettingValue, WorkspaceAutomation } from '@vikha/domain';
import { test } from 'vitest';
import { OutOfReachError } from '../../src/domain/seen.ts';
import {
  automationsAsked,
  automationsSeen,
  everyonesAsked,
  isEveryonesLeft,
  settingsAsked,
  settingsSeen,
  sightOf,
} from '../../src/domain/settingsSeen.ts';
import { makeAutomation } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { rightsOn, rightsTo } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** Settings with an entry of the site and the app, of Dana and Omar, and one of everyone's. */
function makeShared(): Settings {
  return {
    blockedLimit: 3,
    hiddenProjects: ['app', 'site'],
    priorities: { site: 100, app: 90 },
    deadlines: { app: 'ongoing' },
    hiddenPeople: ['omar'],
    peopleOrder: ['omar', 'dana'],
    people: { dana: { hours: 160 }, omar: { hours: 80 } },
  };
}

/** A save by one who sees the site and Dana, setting the app's place in the order too. */
function makeAsked(): Settings {
  return {
    blockedLimit: 5,
    hiddenProjects: [],
    priorities: { site: 80, app: 1 },
    deadlines: { site: 'dated' },
    peopleOrder: ['dana'],
    people: { dana: { hours: 100 } },
  };
}

/** The site, which Dana works on, and the app, which Omar does. */
const GROUND = {
  projects: [
    { id: 'site', team: ['dana'] },
    { id: 'app', team: ['omar'] },
  ],
  people: [{ id: 'dana' }, { id: 'omar' }],
};

/** The sight of one with these projects and this load, sent the records of Dana, and of Omar too when they see every project. */
function sight(projects: Access['projects'], load: Access['areas']['load'], person: string | null = null) {
  const access = { projects, areas: { ...ROLE_TEMPLATES.owner.areas, load } };
  return sightOf(
    rightsTo(access, person, GROUND),
    projects === 'all' ? [{ id: 'dana' }, { id: 'omar' }] : [{ id: 'dana' }],
  );
}

test('one who sees every project sees no entry of a person whose records they are not sent', () => {
  const { people, peopleOrder, hiddenPeople, hiddenProjects } = settingsSeen(
    makeShared(),
    sightOf(OWNERS_RIGHTS, [{ id: 'dana' }]),
  );
  assert.deepEqual(
    [people, peopleOrder, hiddenPeople, hiddenProjects],
    [{ dana: { hours: 160 } }, ['dana'], [], ['app', 'site']],
  );
});

test('one who sees every project and the load area sees the settings whole', () => {
  assert.deepEqual(settingsSeen(makeShared(), sight('all', 'view')), makeShared());
});

test('one limited to the site sees the entries of the site and of the people their plan shows', () => {
  assert.deepEqual(settingsSeen(makeShared(), sight(['site'], 'view')), {
    blockedLimit: 3,
    hiddenProjects: ['site'],
    priorities: { site: 100 },
    deadlines: {},
    hiddenPeople: [],
    peopleOrder: ['dana'],
    people: { dana: { hours: 160 } },
  });
});

test('hours a month are told only with the load area, a person’s own always', () => {
  const hours = [null, 'omar'].map((me) => settingsSeen(makeShared(), sight('all', 'none', me))['people']);
  assert.deepEqual(hours, [{}, { omar: { hours: 80 } }]);
  assert.deepEqual(settingsSeen(makeShared(), sight(['site'], 'none', 'omar'))['hiddenPeople'], ['omar']);
});

test('without the load area a person the plan shows is seen in the lists of people, their hours not', () => {
  const shared = { ...makeShared(), hiddenPeople: ['omar', 'dana'] };
  const { hiddenPeople, peopleOrder, people } = settingsSeen(shared, sight(['site'], 'none'));
  assert.deepEqual([hiddenPeople, peopleOrder, people], [['dana'], ['dana'], {}]);
});

test('an entry that is no id is seen by nobody, and a setting of entries kept as something else is left as it is', () => {
  const odd = { hiddenProjects: ['site', 7], priorities: null, deadlines: 'none' };
  assert.deepEqual(settingsSeen(odd, sight('all', 'view')), { ...odd, hiddenProjects: ['site'] });
});

test('a save by one limited to the site leaves the entries of the rest as kept, and sets none of them', () => {
  assert.deepEqual(settingsAsked(makeAsked(), makeShared(), sight(['site'], 'view')), {
    blockedLimit: 5,
    hiddenProjects: ['app'],
    priorities: { site: 80, app: 90 },
    deadlines: { site: 'dated', app: 'ongoing' },
    hiddenPeople: ['omar'],
    peopleOrder: ['dana', 'omar'],
    people: { dana: { hours: 100 }, omar: { hours: 80 } },
  });
});

test('a save by one who sees everything is kept as sent, with no entry brought back', () => {
  const asked = { blockedLimit: 5, priorities: { site: 1 }, hiddenProjects: [] };
  const saved = settingsAsked(asked, makeShared(), sight('all', 'edit'));
  assert.deepEqual([saved['blockedLimit'], saved['priorities'], saved['hiddenProjects']], [5, { site: 1 }, []]);
});

/** Values of another kind than values by id, and values of another kind than a list, each naming the site alone. */
const [NOT_BY_ID, NO_LIST]: [SettingValue[], SettingValue[]] = [
  [null, 'none', 7, ['site']],
  [null, { site: 1 }],
];

/** What the setting is after a save of each of these over it kept as this, by one seeing these projects. */
function savedAs(sent: readonly SettingValue[], kept: SettingValue, projects: Access['projects']): unknown[] {
  return sent.map(
    (value) => settingsAsked({ deadlines: value }, { deadlines: kept }, sight(projects, 'view'))['deadlines'],
  );
}

test('an entry the save does not see stays as kept, alone, whatever is sent as another kind in its place', () => {
  assert.deepEqual(savedAs(NOT_BY_ID, { app: 1, site: 2 }, ['site']), Array(4).fill({ app: 1 }));
  assert.deepEqual(savedAs(NO_LIST, ['app', 'site'], ['site']), Array(2).fill(['app']));
});

test('a setting sent as another kind is kept as sent when it is kept with no entry the save does not see', () => {
  assert.deepEqual(savedAs(NOT_BY_ID, { app: 1, site: 2 }, 'all'), NOT_BY_ID);
  assert.deepEqual(savedAs(NO_LIST, ['app', 'site'], 'all'), NO_LIST);
  assert.deepEqual(savedAs(NOT_BY_ID, { site: 2 }, ['site']), NOT_BY_ID);
  assert.deepEqual(savedAs(NO_LIST, 'none', ['site']), NO_LIST);
});

test('of the settings of the whole workspace a limited save asks for the kept ones, each left out as it is kept', () => {
  const asked = { blockedLimit: 5, horizonWeeks: 6, toString: 1, priorities: { site: 80 } };
  assert.deepEqual(everyonesAsked(asked, { blockedLimit: 3, autoUpdate: false }), {
    blockedLimit: 5,
    autoUpdate: false,
    priorities: { site: 80 },
  });
});

test('the settings of the whole workspace are left while each is as kept, whatever the entries of projects and people', () => {
  const kept = { ...makeShared(), workspace: { currency: 'EUR', logKeep: '1y' } };
  const asked: Settings[] = [
    { blockedLimit: 3, workspace: { logKeep: '1y', currency: 'EUR' }, priorities: { site: 1 } },
    { ...kept, blockedLimit: 5 },
    { ...kept, workspace: { currency: 'EUR' } },
  ];
  assert.deepEqual(
    asked.map((settings) => isEveryonesLeft(kept, settings)),
    [true, false, false],
  );
});

/** An automation of the site, one of the app and two for every project, as kept. */
function makeKeptAutomations(): Record<'site' | 'app' | 'every' | 'digest', WorkspaceAutomation> {
  return {
    site: makeAutomation({ id: 'site', project: 'site' }),
    app: makeAutomation({ id: 'app', project: 'app' }),
    every: makeAutomation({ id: 'every' }),
    digest: makeAutomation({ id: 'digest', action: 'digest' }),
  };
}

/** What a save of these automations by one seeing these projects is refused with, over the ones kept; null: it is not. */
function refusalOf(asked: readonly WorkspaceAutomation[], projects: Access['projects']): string | null {
  try {
    automationsAsked(asked, Object.values(makeKeptAutomations()), rightsOn(projects));
    return null;
  } catch (error: unknown) {
    return error instanceof OutOfReachError ? error.message : String(error);
  }
}

test('one limited to the site sees its automations and those for every project, one who sees them all the rest too', () => {
  const { site, app, every, digest } = makeKeptAutomations();
  assert.deepEqual(automationsSeen([site, app, every, digest], rightsOn(['site'])), [site, every, digest]);
  assert.deepEqual(automationsSeen([site, app, every, digest], OWNERS_RIGHTS), [site, app, every, digest]);
});

test('a person limited to the site changes, adds and removes its automations, those for every project sent as kept', () => {
  const { site, app, every, digest } = makeKeptAutomations();
  const kept = [site, app, every, digest];
  const [off, more] = [
    { ...site, on: false },
    { ...site, id: 'more' },
  ];
  const saves = [[every, off, digest, more], [every, digest], kept].map((asked) =>
    automationsAsked(asked, kept, rightsOn(['site'])),
  );
  assert.deepEqual(saves, [
    [every, off, digest, more, app],
    [every, digest, app],
    [site, every, digest, app],
  ]);
});

test('a person limited to the site neither changes, leaves out, adds nor reorders an automation for every project', () => {
  const { site, every, digest } = makeKeptAutomations();
  const asked = [
    [site, { ...every, on: false }, digest],
    [site, every],
    [site, every, digest, makeAutomation({ id: 'more' })],
    [site, digest, every],
    [every, digest, { ...site, project: null }],
  ];
  const refused = 'Only a person who sees every project changes an automation for every project';
  assert.deepEqual(
    asked.map((automations) => refusalOf(automations, ['site'])),
    [refused, refused, refused, refused, refused],
  );
  assert.deepEqual(
    asked.map((automations) => refusalOf(automations, 'all')),
    [null, null, null, null, null],
  );
});

test('an automation for every project sent with its fields in another order is the one kept', () => {
  const { every, digest } = makeKeptAutomations();
  const { id, ...rest } = every;
  assert.equal(refusalOf([{ ...rest, id }, digest], ['site']), null);
});

test('one who sees every project changes, adds and removes the automations of any and of every project', () => {
  const { site, app, every } = makeKeptAutomations();
  const asked = [{ ...every, on: false }, app, makeAutomation({ id: 'more' })];
  assert.deepEqual(automationsAsked(asked, [site, app, every], OWNERS_RIGHTS), asked);
});

test('a person limited to the site sets nothing of an automation of the app, which stays as kept', () => {
  const { site, app } = makeKeptAutomations();
  assert.deepEqual(automationsAsked([{ ...app, on: false }, site], [site, app], rightsOn(['site'])), [site, app]);
});
