// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings: the workspace it makes, a token left empty kept, and a value the copy's
 * environment sets neither changed nor overwritten.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { changedWorkspace, settingsSaved, touchedFixed } from '../../src/domain/workspaceChange.ts';
import { keptCalendar } from '../../src/domain/connectedCalendar.ts';
import { makeConnected, makeCalendarGrant } from '../connecting.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeAutomation, makeFixed, makeIcon, makeWorkspaceChange, makeWorkspaceSecrets } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

test('a save sets the name, the tracker, the calendar and the time zone, and keeps the token and the team', () => {
  const held = makeKeptWorkspace({ secrets: makeWorkspaceSecrets({ trackerToken: '' }) });
  const next = changedWorkspace(held, makeWorkspaceChange({ token: null }), {});
  assert.deepEqual(
    [next.name, next.settings.tracker, next.settings.timeOff, next.settings.team],
    [
      'Lumen Works',
      { site: 'https://lumen.example', projects: ['LUMEN'], email: 'pm@lumen.example', prioritiesPage: '7' },
      { calendarId: 'time-off@lumen.example' },
      { ...makeSeedTeam(), timezone: 'Europe/Warsaw' },
    ],
  );
  assert.deepEqual([next.id, next.secrets], [held.id, held.secrets]);
});

test('a token typed replaces the one set, and the fields, statuses, AI and automations are kept as sent', () => {
  const ai = { on: false, provider: 'anthropic' as const, model: 'opus' as const };
  const tracker = {
    ...makeWorkspaceChange().tracker,
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'In Progress' as const },
  };
  const change = makeWorkspaceChange({ token: 'token-2', tracker, ai, automations: [makeAutomation()] });
  const next = changedWorkspace(makeKeptWorkspace(), change, {});
  assert.deepEqual(
    [next.secrets.trackerToken, next.settings.tracker.fields, next.settings.tracker.statuses],
    ['token-2', { project: 'customfield_1', start: 'customfield_2' }, { Doing: 'In Progress' }],
  );
  assert.deepEqual([next.settings.ai, next.settings.automations], [ai, [makeAutomation()]]);
});

test('an AI left unsaved keeps the one kept, and a workspace with no team gets one with the time zone', () => {
  const ai = { on: false, provider: 'anthropic' as const };
  const held = makeKeptWorkspace();
  const next = changedWorkspace(
    { ...held, settings: { ...held.settings, ai, team: undefined } },
    makeWorkspaceChange({ token: 'token-2' }),
    {},
  );
  assert.deepEqual([next.settings.ai, next.settings.team], [ai, { timezone: 'Europe/Warsaw' }]);
});

test('every value the environment sets, sent as it runs, keeps the kept one; the name is saved', () => {
  const held = makeKeptWorkspace();
  const next = changedWorkspace(held, makeWorkspaceChange(), makeFixed());
  assert.deepEqual(
    [next.name, next.settings.tracker, next.settings.timeOff, next.secrets],
    [
      'Lumen Works',
      { site: 'https://acme.example', projects: ['ACME'], email: 'pm@acme.example', prioritiesPage: '42' },
      { calendarId: 'time-off@acme.example' },
      held.secrets,
    ],
  );
});

test('a time zone the team file sets leaves the kept team as it is', () => {
  const next = changedWorkspace(makeKeptWorkspace(), makeWorkspaceChange({ token: 'token-2' }), {
    timezone: 'Europe/Warsaw',
  });
  assert.deepEqual(next.settings.team, makeSeedTeam());
});

test('a save that sets what the environment sets otherwise is refused, naming the parts in the window’s order', () => {
  const fixed = makeFixed({ timezone: 'Europe/Kyiv', site: 'https://acme.example', token: 'token-1' });
  const change = makeWorkspaceChange({ token: 'token-2' });
  assert.throws(
    () => changedWorkspace(makeKeptWorkspace(), change, fixed),
    new RefusedError("The copy's environment sets these settings; change them there: site, token, timezone"),
  );
});

test('a token left as set touches no token the environment sets, and the same token typed again neither', () => {
  const fixed = { token: 'token-1' };
  assert.deepEqual(
    [touchedFixed(makeWorkspaceChange(), fixed), touchedFixed(makeWorkspaceChange({ token: 'token-1' }), fixed)],
    [[], []],
  );
});

test('a save may not turn the AI on, which takes its key; one already on stays on', () => {
  const on = { on: true, provider: 'anthropic' as const };
  const held = makeKeptWorkspace();
  const running = { ...held, settings: { ...held.settings, ai: on } };
  assert.throws(() => changedWorkspace(held, makeWorkspaceChange({ ai: on, token: 'token-2' }), {}), {
    name: 'RefusedError',
    message: "The AI is turned on with the workspace's own key, which Vikha does not keep yet",
  });
  assert.deepEqual(changedWorkspace(running, makeWorkspaceChange({ ai: on, token: 'token-2' }), {}).settings.ai, on);
});

/** What a save that would send the token set to another tracker is told. */
const NO_OTHER_PLACE = {
  name: 'RefusedError',
  message: 'A new tracker address or account takes its token typed again; the token set goes to no other place',
};

test('the token set goes to no other tracker: a new address or account without its token typed is refused', () => {
  const held = makeKeptWorkspace();
  const same = {
    ...makeWorkspaceChange().tracker,
    site: held.settings.tracker.site,
    email: held.settings.tracker.email,
  };
  const elsewhere = makeWorkspaceChange({ tracker: { ...same, site: 'https://elsewhere.example' } });
  const otherAccount = makeWorkspaceChange({ tracker: { ...same, email: 'someone@elsewhere.example' } });
  assert.throws(() => changedWorkspace(held, elsewhere, {}), NO_OTHER_PLACE);
  assert.throws(() => changedWorkspace(held, otherAccount, {}), NO_OTHER_PLACE);
  const kept = changedWorkspace(held, makeWorkspaceChange({ tracker: same }), {});
  assert.equal(kept.secrets.trackerToken, held.secrets.trackerToken);
});

test('the environment’s token goes only to the tracker it was set for, the token left as set', () => {
  const held = makeKeptWorkspace();
  const tracker = {
    ...makeWorkspaceChange().tracker,
    site: 'https://elsewhere.example',
    email: held.settings.tracker.email,
  };
  const change = makeWorkspaceChange({ tracker, token: null });
  assert.throws(() => changedWorkspace(held, change, { token: 'token-9' }), NO_OTHER_PLACE);
});

test('the environment’s token typed as it runs goes to no other tracker, and on the same one keeps the token held', () => {
  const held = makeKeptWorkspace();
  const fixed = { token: 'token-9' };
  const tracker = {
    ...makeWorkspaceChange().tracker,
    site: 'https://elsewhere.example',
    email: held.settings.tracker.email,
  };
  const same = { ...tracker, site: held.settings.tracker.site };
  assert.throws(
    () => changedWorkspace(held, makeWorkspaceChange({ tracker, token: 'token-9' }), fixed),
    NO_OTHER_PLACE,
  );
  const kept = changedWorkspace(held, makeWorkspaceChange({ tracker: same, token: 'token-9' }), fixed);
  assert.equal(kept.secrets.trackerToken, 'token-1');
});

test('#387 AC6: an icon put in is kept, stays with a save that sends it again, and is gone once taken away', () => {
  const held = makeKeptWorkspace({ secrets: makeWorkspaceSecrets({ trackerToken: '' }) });
  const kept = changedWorkspace(held, makeWorkspaceChange({ logo: makeIcon() }), {});
  const gone = changedWorkspace(kept, makeWorkspaceChange({ logo: null }), {});
  assert.deepEqual([kept.settings.logo, gone.settings.logo], [makeIcon(), undefined]);
});

test('#427 AC1: a save keeps the calendar let in with the rest of the settings, by one who is not the owner too', () => {
  const held = makeKeptWorkspace();
  const teamCalendar = { account: makeEmail(), id: 'team-calendar', again: true };
  const change = makeWorkspaceChange({ calendar: held.settings.timeOff.calendarId, token: 'token-2', teamCalendar });
  const saver = { rights: OWNERS_RIGHTS, given: makeCalendarGrant() } as const;
  const next = settingsSaved(change, makeEmail(), saver)(held, {});
  assert.deepEqual([keptCalendar(next), next.name], [{ connected: makeConnected(), key: 'key-1' }, 'Lumen Works']);
  const later = settingsSaved({ ...change, token: null, teamCalendar: null }, makeEmail('omar'), {
    ...saver,
    given: null,
  });
  assert.deepEqual(keptCalendar(later(next, {})), keptCalendar(next));
});

test('#427: no calendar is connected where the copy’s environment sets one, and one connected before may be let go', () => {
  const teamCalendar = { account: makeEmail(), id: 'team-calendar', again: true };
  const fixed = makeFixed();
  const touched = [teamCalendar, 'off' as const, null].map((asked) =>
    touchedFixed({ ...makeWorkspaceChange(), teamCalendar: asked }, { calendar: fixed.calendar ?? '' }),
  );
  assert.deepEqual(touched, [['calendar'], [], []]);
});

test('#427: a calendar connected touches no other setting the environment sets, sent as it runs', () => {
  const teamCalendar = { account: makeEmail(), id: 'team-calendar', again: true };
  const change = makeWorkspaceChange({ teamCalendar });
  assert.deepEqual(touchedFixed(change, { site: change.tracker.site, timezone: change.timezone }), []);
});
