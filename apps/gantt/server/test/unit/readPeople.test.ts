// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the team through the use case: everyone on the plan by the ids money is recorded under, the work email only
 * with the people area, the days away only with the time off area, and why somebody is away only for one who may edit
 * time off and for the person themselves.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access } from '@vikha/domain';
import { test } from 'vitest';
import { readPeople } from '../../src/application/people.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** A member's rights with these areas changed. */
function makeAreas(areas: Partial<Access['areas']> = {}): Access {
  const { member } = ROLE_TEMPLATES;
  return { ...member, areas: { ...member.areas, ...areas } };
}

/** Dana, who holds the site's milestone, away sick; Pat away for two hours; and Lee. */
function makeTeamPlan() {
  return makeEmptyPlan({
    items: [makeMilestone({ assignee: 'dev-1' })],
    people: [
      { id: 'dev-1', name: 'Dana Developer', short: 'DD', norm: 30 },
      { id: 'pm-1', name: 'Pat', short: 'P', norm: 40 },
      { id: 'dev-9', name: 'Lee', short: 'L', norm: 40 },
    ],
    timeOff: [
      { person: 'dev-1', from: '2026-12-07', to: '2026-12-08', note: 'Dana - sick', hours: null },
      { person: 'pm-1', from: '2026-12-09', to: '2026-12-09', note: 'Pat - dentist', hours: 2 },
    ],
  });
}

/** The team as one with this access, known by this email, reads it; Pat owns the copy, matched to their person. */
function readBy(access: Access, email: string | null) {
  const matches = { [makeEmail('pat')]: 'pm-1' };
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('pat'), matches });
  const copy = { held: () => makeKeptWorkspace({ settings }), team: async () => teamFrom(makeSeedTeam()) };
  const plans = { last: () => Promise.resolve({ plan: makeTeamPlan(), notes: [] }) };
  return readPeople({ plans, copy }, { access, email });
}

/** Each person's id with the notes of their days away. */
async function notesRead(access: Access, email: string | null): Promise<unknown[]> {
  const people = await readBy(access, email);
  return people.map(({ id, timeOff }) => [id, timeOff?.map((away) => away.note)]);
}

test('the owner reads everyone on the plan: id, name, weekly hours, email (null when unknown) and time off', async () => {
  assert.deepEqual(await readBy(ROLE_TEMPLATES.owner, null), [
    {
      ...{ id: 'dev-1', name: 'Dana Developer', weekHours: 30, email: makeEmail() },
      timeOff: [{ from: '2026-12-07', to: '2026-12-08', hours: null, note: 'Dana - sick' }],
    },
    {
      ...{ id: 'pm-1', name: 'Pat', weekHours: 40, email: null },
      timeOff: [{ from: '2026-12-09', to: '2026-12-09', hours: 2, note: 'Pat - dentist' }],
    },
    { id: 'dev-9', name: 'Lee', weekHours: 40, email: null, timeOff: [] },
  ]);
});

test('#423 AC5: without the people and time off areas only what the plan carries is read, and one’s own days', async () => {
  assert.deepEqual(await readBy(makeAreas({ people: 'none', timeOff: 'none' }), makeEmail()), [
    {
      ...{ id: 'dev-1', name: 'Dana Developer', weekHours: 30 },
      timeOff: [{ from: '2026-12-07', to: '2026-12-08', hours: null, note: 'Dana - sick' }],
    },
    { id: 'pm-1', name: 'Pat', weekHours: 40 },
    { id: 'dev-9', name: 'Lee', weekHours: 40 },
  ]);
});

test('a colleague reads that somebody is away, never why, and why for their own days', async () => {
  const [colleague] = await readBy(makeAreas(), makeEmail('lee'));
  assert.deepEqual(colleague?.timeOff, [{ from: '2026-12-07', to: '2026-12-08', hours: null }]);
  assert.deepEqual(
    [await notesRead(makeAreas(), makeEmail()), await notesRead(makeAreas(), null)],
    [
      [
        ['dev-1', ['Dana - sick']],
        ['pm-1', [undefined]],
        ['dev-9', []],
      ],
      [
        ['dev-1', [undefined]],
        ['pm-1', ['Pat - dentist']],
        ['dev-9', []],
      ],
    ],
  );
});

test('one who may edit time off reads why everyone is away', async () => {
  assert.deepEqual(await notesRead(makeAreas({ timeOff: 'edit' }), makeEmail('lee')), [
    ['dev-1', ['Dana - sick']],
    ['pm-1', ['Pat - dentist']],
    ['dev-9', []],
  ]);
});

test('one limited to a project reads the people its records name, and themselves', async () => {
  const ids = async (person: string): Promise<string[]> => {
    const people = await readBy({ ...makeAreas(), projects: ['site'] }, makeEmail(person));
    return people.map(({ id }) => id);
  };
  assert.deepEqual([await ids('dana'), await ids('pat'), await ids('lee')], [['dev-1'], ['dev-1', 'pm-1'], ['dev-1']]);
});
