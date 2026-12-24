// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The settings one person sees and saves: the entries of their projects and people alone, everyone's other settings
 * whole; what they do not see stays as it was kept, neither lost by their save nor set by it.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type Settings } from '@vikha/domain';
import { test } from 'vitest';
import {
  automationsAsked,
  automationsSeen,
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

test('one limited to the site sees its automations and those of every project, and their save leaves the rest', () => {
  const [site, app, every] = ['site', 'app', null].map((project) => makeAutomation({ project }));
  assert.ok(site !== undefined && app !== undefined && every !== undefined);
  assert.deepEqual(automationsSeen([site, app, every], ['site']), [site, every]);
  assert.deepEqual(automationsSeen([site, app, every], 'all'), [site, app, every]);
  assert.deepEqual(automationsAsked([every, app, app], [site, app], ['site']), [every, app]);
});
