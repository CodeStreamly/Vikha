// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What waits for the tracker's answer on the page goes by the rights whoever asked has once it has come: a project is
 * made, and the tracker's projects are told, only to one who may still make projects.
 *
 * @remarks
 * Dana is a manager of Nadia's workspace, which reads Acme's website (`test/picking.ts`), until the tracker is asked.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { TrackerCheck } from '../../src/application/trackerCheck.ts';
import { JiraAccounts } from '../../src/infrastructure/atlassian/accounts.ts';
import { posted, read } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana } from '../grantPeople.ts';
import { FakeJira } from '../jiraSite.ts';
import { answeringAfter, listedTo, makePicking, pickedBy, pickerOf } from '../picking.ts';

/** The answer to one who is not in the workspace. */
const NOT_IN = [403, { error: 'You are not in this workspace' }];

/** The refusal of one who makes no projects. */
const NO_MAKER = [403, { error: 'Only someone who may make projects in this workspace makes one' }];

/** The access of one who edits the settings and sees every project. */
const EDITS_SETTINGS = { areas: { settings: 'edit' } } as const;

/** The place of one who edits them and sees the website alone. */
const LIMITED = { role: 'manager', access: { ...EDITS_SETTINGS, projects: ['acmewebsite'] } } as const;

/** Why one who sees only some projects checks no connection. */
const SEES_ALL = "Only a person who sees every project checks the tracker's connection";

test.each([
  ['left', { state: 'left' }, NOT_IN],
  ['makes no projects any more', { role: 'member' }, NO_MAKER],
] as const)('a project is made for nobody who %s once the tracker has answered', async (_, place, refused) => {
  const picking = await makePicking();
  const dana = await pickerOf(picking);
  answeringAfter(picking.jira, () => dana.setDana(place));
  assert.deepEqual([await pickedBy(dana), picking.memory.projects.known], [refused, []]);
});

test.each([
  ['left', { state: 'left' }, NOT_IN],
  ['makes no projects any more', { role: 'member' }, NO_MAKER],
] as const)('the tracker’s projects are told to nobody who %s once it has answered', async (_, place, refused) => {
  const picking = await makePicking();
  const dana = await pickerOf(picking);
  answeringAfter(picking.jira, () => dana.setDana(place));
  assert.deepEqual(await listedTo(dana), refused);
});

test.each([
  ['left', { state: 'left' }, NOT_IN],
  ['sees only some projects', LIMITED, [403, { error: SEES_ALL }]],
] as const)(
  'what a checked connection found is told to nobody who %s once the tracker has answered',
  async (_, place, refused) => {
    const [jira, { copy }] = [new FakeJira(), await openKeptCopy()];
    const tracker = new TrackerCheck(copy, new JiraAccounts(jira.send));
    const dana = await danasClient('read', { dana: { ...LIMITED, access: EDITS_SETTINGS }, swapped: { tracker } });
    answeringAfter(jira, () => dana.setDana(place));
    const asked = { site: 'https://acme.example', email: makeEmail('pm'), token: null };
    assert.deepEqual(await read(await dana.fetch(fromDana(posted('/api/workspace/tracker', asked)))), refused);
  },
);
