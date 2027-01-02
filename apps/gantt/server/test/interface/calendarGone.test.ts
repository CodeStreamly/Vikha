// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's calendar gone from the server's answers: the settings tell of none and connect none, and a save from a
 * page opened before the update, which still names one, keeps the rest and nothing of it.
 *
 * @remarks
 * Called without a socket, as the router answers; Dana (`access-1`) owns the workspace.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { makeEmail } from '../factories.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { asDana, makeSignedInApp, sendingAsDana } from '../signedIn.ts';
import { makeAutomation, makeWindowLeft, makeWorkspaceChange } from '../workspaces.ts';

/** An answer's workspace, by its fields. */
const ANSWER = z.object({ workspace: z.record(z.string(), z.unknown()) });

/** What a page opened before the update still says of the calendar in its save. */
const SAID_BEFORE = {
  calendar: 'team-calendar',
  teamCalendar: { account: makeEmail(), id: 'team-calendar', again: true },
};

/** The save of a page opened before the update: Lumen Works' settings, and the calendar it still shows. */
function saveBefore(): string {
  const workspace = { ...makeWorkspaceChange({ token: 'token-2' }), ...SAID_BEFORE };
  return JSON.stringify({ workspace, why: { comment: '', summary: 'Name: Acme → Lumen Works' } });
}

test('AC1: the owner’s settings tell of no calendar, and a page opened before the update still reads them', async () => {
  const send = await asDana(makeEmail());
  const [status, body] = await send('/api/workspace');
  const { workspace } = ANSWER.parse(body);
  const { name, calendar, teamCalendar, connectsCalendar } = workspace;
  assert.deepEqual([status, name, calendar, teamCalendar, connectsCalendar], [200, 'Acme', '', null, false]);
});

test('AC1: nothing connects a calendar: where that was begun, read and answered there is nothing any more', async () => {
  const { app, ...made } = await makeSignedInApp(makeEmail());
  const send = sendingAsDana({ app, ...made });
  const [begun, read] = [await send('/api/workspace/calendar', 'POST', '{}'), await send('/api/workspace/calendar')];
  const headers = { Host: '127.0.0.1' };
  const back = await app.fetch(new Request('http://127.0.0.1/auth/calendar?state=a', { headers }));
  assert.deepEqual([begun[0], read[0], back.status, back.headers.getSetCookie()], [404, 404, 404, []]);
});

test('AC1: a save that still names a calendar keeps the rest of it, and nothing of the calendar', async () => {
  const made = await makeSignedInApp(makeEmail());
  const [status] = await sendingAsDana(made)('/api/workspace', 'PUT', saveBefore());
  const { kept } = made.memory.store;
  assert.deepEqual([status, kept?.name, kept?.secrets], [200, 'Lumen Works', { trackerToken: 'token-2' }]);
  assert.equal(JSON.stringify(kept).includes('alendar'), false);
});

test.each([
  ['names one', SAID_BEFORE],
  ['names none', { calendar: '', teamCalendar: null }],
])(
  'AC1: a page opened before the update, which %s, saves the automations of a person who sees only some projects',
  async (_name, said) => {
    const [site, why] = [
      makeAutomation({ id: 'site', project: 'acmewebsite' }),
      { comment: '', summary: 'Automations' },
    ];
    const [nadia, members] = [makeEmail('nadia'), new MemoryMembers()];
    const access = { areas: { settings: 'edit' as const }, projects: ['acmewebsite'] };
    const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', access });
    await members.keep('workspace-1', { member, by: nadia, note: '' });
    const { app, memory } = await makeSignedInApp(nadia, members);
    await memory.copy.change(makeWindowLeft({ automations: [site] }), { by: nadia, ...why }, OWNERS_RIGHTS);
    const workspace = { ...makeWindowLeft({ automations: [{ ...site, on: false }] }), ...said };
    const [status] = await sendingAsDana({ app })('/api/workspace', 'PUT', JSON.stringify({ workspace, why }));
    assert.deepEqual([status, memory.store.kept?.settings.automations?.map(({ on }) => on)], [200, [false]]);
  },
);
