// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace's parts are built from: the calendar's consent file, the calendar chosen, a task's address, the
 * tracker's name.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { GoogleCalendar } from '../../src/infrastructure/calendar/google.ts';
import { IcsCalendar } from '../../src/infrastructure/calendar/ics.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { atlassian, browseBase, calendarConsent, timeOffCalendar, tokenFile, trackerOf } from '../../src/parts.ts';
import { makeEmail } from '../factories.ts';
import { folder } from '../serving.ts';
import { makeWorkspaceEnv } from '../workspaces.ts';

test("the calendar's consent is kept in the secrets folder unless the environment names another file", () => {
  assert.deepEqual(
    [tokenFile({}), tokenFile({ GOOGLE_CALENDAR_TOKEN_FILE: '/kept/token.json' })],
    ['/secrets/google-calendar-token.json', '/kept/token.json'],
  );
});

test('consent saved with no calendar named reads the iCal address, and a calendar named without consent reads none', () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{}');
  const ics = timeOffCalendar({ TIME_OFF_ICS_URL: 'https://calendar.acme.example/off.ics' }, 'Europe/Kyiv', token);
  const none = timeOffCalendar({ TIME_OFF_CALENDAR_ID: 'team' }, 'Europe/Kyiv', join(folder(), 'none.json'));
  assert.deepEqual([ics instanceof IcsCalendar, none], [true, null]);
});

test("only the copy's first workspace reads a calendar through the copy's consent; one beside it reads none with it", () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{"refresh_token": "r", "client_id": "c", "client_secret": "s", "type": "authorized_user"}');
  const env = { GOOGLE_CALENDAR_TOKEN_FILE: token, TIME_OFF_CALENDAR_ID: makeEmail('omar') };
  const first = timeOffCalendar(env, 'Europe/Kyiv', calendarConsent(env, true));
  const beside = timeOffCalendar(env, 'Europe/Kyiv', calendarConsent(env, false));
  assert.deepEqual([first instanceof GoogleCalendar, beside], [true, null]);
});

test("a task opens at the site's browse address, and nowhere without a site", () => {
  assert.deepEqual([browseBase('https://acme.example'), browseBase('')], ['https://acme.example/browse/', '']);
});

test('a tracker is named when its account is set or the demo stands in for it, and none is named without either', () => {
  const clock = { today: () => '2026-12-18', minute: () => '2026-12-18T09:30' };
  const [cacheOnly] = atlassian({}, 'UTC', { folder: folder(), shape: USUAL_SHAPE });
  const [mirrored] = atlassian(makeWorkspaceEnv(), 'UTC', { folder: folder(), shape: USUAL_SHAPE });
  assert.deepEqual(
    [
      trackerOf(makeWorkspaceEnv(), mirrored),
      trackerOf({}, new DemoTracker(clock)),
      trackerOf({}, cacheOnly),
      trackerOf(makeWorkspaceEnv({ JIRA_PROJECT: '' }), cacheOnly),
    ],
    ['Jira', 'Jira', null, null],
  );
});
