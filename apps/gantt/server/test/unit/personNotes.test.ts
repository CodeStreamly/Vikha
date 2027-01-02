// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The notes a member keeps on people for themself (#12): read and written by the address they sign in with alone, over
 * whichever workspace the copy holds.
 *
 * @remarks
 * Dana (`dev-1`) is a member of a team with Pat (`pm-1`), who owns the workspace; now is 14:05 on 9 Dec 2026.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { heldPeople } from '../../src/application/heldPeople.ts';
import { NotFoundError } from '../../src/application/money.ts';
import { keepNote, ownNotes, type NoteSources } from '../../src/application/personNotes.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { MemoryNotes } from '../cards.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { makeRights } from '../rights.ts';
import { askerWith } from '../savers.ts';
import type { SavingAsker } from '../../src/application/author.ts';

/** The workspace's notes, on a plan with Dana and Pat; its owner is Pat unless said that it has none. */
function makeSources(owned: { owner?: string } = { owner: makeEmail('pat') }): NoteSources {
  const kept = makeKeptWorkspace({ settings: makeWorkspaceSettings({ team: makeSeedTeam(), ...owned }) });
  const copy = { held: () => kept, team: () => Promise.resolve(teamFrom(makeSeedTeam())) };
  const plan = makeEmptyPlan({ people: makePeopleAway(['dev-1', 'pm-1']).people });
  const last = () => Promise.resolve({ plan, notes: [] });
  return { plans: { last }, copy, clock: { minute: () => '2026-12-09T14:05' }, notes: new MemoryNotes() };
}

/** Whoever signs in with this address (null: the copy's owner), a member. */
function makeAsker(email: string | null): SavingAsker {
  return askerWith(makeRights({ role: 'member' }), email);
}

/** Pat, who owns the workspace, asking for a copy that asks nobody to sign in. */
const OWNER = makeAsker(null);

test('AC5: a note is its author’s alone, by their address in any case, and neither the person nor the owner gets it', async () => {
  const sources = makeSources();
  const kept = await keepNote(sources, { person: 'pm-1', text: ' Likes a call ' }, makeAsker(makeEmail()));
  const note = { text: 'Likes a call', at: '2026-12-09T14:05' };
  const read = (email: string | null): Promise<unknown> => ownNotes(sources, makeAsker(email));
  assert.deepEqual(
    [kept, await read(makeEmail().toUpperCase()), await read(makeEmail('pat')), await read(null)],
    [note, { 'pm-1': note }, {}, {}],
  );
});

test('AC5: the owner of a copy that asks nobody to sign in keeps theirs by their own address', async () => {
  const sources = makeSources();
  await keepNote(sources, { person: 'dev-1', text: 'Mine' }, OWNER);
  assert.deepEqual(Object.keys(await ownNotes(sources, makeAsker(makeEmail('pat')))), ['dev-1']);
});

test('AC5: a note written again takes the place of the one before, and an empty one is none', async () => {
  const [sources, dana] = [makeSources(), makeAsker(makeEmail())];
  await keepNote(sources, { person: 'pm-1', text: 'One' }, dana);
  await keepNote(sources, { person: 'pm-1', text: 'Two' }, dana);
  const second = await ownNotes(sources, dana);
  const gone = await keepNote(sources, { person: 'pm-1', text: '  ' }, dana);
  assert.deepEqual([second['pm-1']?.text, gone, await ownNotes(sources, dana)], ['Two', null, {}]);
});

test('a note on nobody of the plan, one too long and one nobody is known to write are refused', async () => {
  const dana = makeAsker(makeEmail());
  await assert.rejects(keepNote(makeSources(), { person: 'dev-9', text: 'x' }, dana), new NotFoundError('dev-9'));
  await assert.rejects(
    keepNote(makeSources(), { person: 'pm-1', text: 'x'.repeat(5001) }, dana),
    new RefusedError('a note is up to 5000 characters'),
  );
  const unowned = makeSources({});
  await assert.rejects(
    keepNote(unowned, { person: 'dev-1', text: 'x' }, OWNER),
    new RefusedError('sign in to keep a note'),
  );
  assert.deepEqual(await ownNotes(unowned, OWNER), {});
});

test('the author reads their note on one who is not on the plan, and it is not found for a change', async () => {
  const [sources, dana] = [makeSources(), makeAsker(makeEmail())];
  const note = await keepNote(sources, { person: 'pm-1', text: 'Mine' }, dana);
  const gone = { ...sources, plans: { last: () => Promise.resolve({ plan: makeEmptyPlan(), notes: [] }) } };
  await assert.rejects(keepNote(gone, { person: 'pm-1', text: '' }, dana), new NotFoundError('pm-1'));
  assert.deepEqual(await ownNotes(gone, dana), { 'pm-1': note });
});

test('a note of exactly the longest length is kept whole', async () => {
  const text = 'x'.repeat(5000);
  const kept = await keepNote(makeSources(), { person: 'pm-1', text }, makeAsker(makeEmail()));
  assert.deepEqual(kept, { text, at: '2026-12-09T14:05' });
});

test('the notes served are of whichever workspace the copy holds at each call', async () => {
  const { copy, notes } = await openCopy();
  const held = heldPeople(copy).notes;
  await copy.welcome(makeNewcomer());
  const note = { text: 'Mine', at: '2026-12-09T14:05' };
  await held.keep(makeEmail(), 'pm-1', note);
  assert.deepEqual([await held.of(makeEmail()), await notes.of(makeEmail())], [{ 'pm-1': note }, { 'pm-1': note }]);
});
