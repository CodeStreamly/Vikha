// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The settings one person sees and saves: the entries of their projects and people alone, everyone's other settings
 * whole; what they do not see stays as it was kept, neither lost by their save nor set by it, and an automation for
 * every project is changed only by one who sees them all.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type Settings, type WorkspaceAutomation } from '@vikha/domain';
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
import { makeViewer } from '../planning.ts';
import { makeAutomation } from '../workspaces.ts';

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

/** The sight of one with these projects and this load, the plan showing Dana alone. */
function sight(projects: Access['projects'], load: Access['areas']['load'], person: string | null = null) {
  const access = { projects, areas: { ...ROLE_TEMPLATES.owner.areas, load } };
  return sightOf(makeViewer(access, person), { people: [{ id: 'dana', name: 'Dana', short: 'D', norm: 40 }] });
}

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

test('a setting sent as another kind than it is kept as is kept as sent', () => {
  const kept = { hiddenProjects: ['app'], priorities: { app: 1 } };
  const asked = { hiddenProjects: { site: 1 }, priorities: null };
  assert.deepEqual(settingsAsked(asked, kept, sight(['site'], 'view')), asked);
  assert.deepEqual(settingsAsked({ priorities: ['site'] }, kept, sight(['site'], 'view'))['priorities'], ['site']);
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
    automationsAsked(asked, Object.values(makeKeptAutomations()), projects);
    return null;
  } catch (error: unknown) {
    return error instanceof OutOfReachError ? error.message : String(error);
  }
}

test('one limited to the site sees its automations and those for every project, one who sees them all the rest too', () => {
  const { site, app, every, digest } = makeKeptAutomations();
  assert.deepEqual(automationsSeen([site, app, every, digest], ['site']), [site, every, digest]);
  assert.deepEqual(automationsSeen([site, app, every, digest], 'all'), [site, app, every, digest]);
});

test('a person limited to the site changes, adds and removes its automations, those for every project sent as kept', () => {
  const { site, app, every, digest } = makeKeptAutomations();
  const kept = [site, app, every, digest];
  const [off, more] = [
    { ...site, on: false },
    { ...site, id: 'more' },
  ];
  const saves = [[every, off, digest, more], [every, digest], kept].map((asked) =>
    automationsAsked(asked, kept, ['site']),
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
  assert.deepEqual(automationsAsked(asked, [site, app, every], 'all'), asked);
});

test('a person limited to the site sets nothing of an automation of the app, which stays as kept', () => {
  const { site, app } = makeKeptAutomations();
  assert.deepEqual(automationsAsked([{ ...app, on: false }, site], [site, app], ['site']), [site, app]);
});
