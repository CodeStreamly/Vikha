// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Access given on the page, by an invitation and by a save, as it is answered to Dana, whose role may or may not give
 * it: what they may do is asked before whose address it is.
 *
 * @remarks
 * Nadia owns the workspace, Omar is in it, Lee is invited and Zoe is unknown to it. No agent's tool gives access.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import type { Invitee } from '../../src/domain/invitation.ts';
import { posted, wholeOf, withoutHeaders, type WholeAnswer } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { fromDana } from '../grantPeople.ts';
import { makeInvitee } from '../inviting.ts';
import { danaWith, EVERYTHING, type Tick, type Work } from '../oneRight.ts';

/** Everybody the access could be of: the owner, one who is in, one invited, one nobody knows, and Dana. */
const NAMES = ['nadia', 'omar', 'lee', 'zoe', 'dana'] as const;

/** What one who may not give access is told. */
const MAY_NOT = 'Only someone who may edit the team changes a person’s access';

/** What one with these acts alone is answered on the page to the same work over each address. */
async function answersOver(ticks: readonly Tick[], work: (name: string) => Work['page']): Promise<WholeAnswer[]> {
  const dana = await danaWith(ticks);
  for (const [name, state] of [
    ['omar', 'active'],
    ['lee', 'invited'],
  ] as const) {
    const member = workspaceMember({ email: makeEmail(name), person: null, role: 'member', state });
    await dana.members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  }
  const answers: WholeAnswer[] = [];
  for (const name of NAMES) {
    const [path, body, method = 'POST'] = work(name);
    answers.push(await wholeOf(await dana.fetch(new Request(fromDana(posted(path, body)), { method }))));
  }
  return answers;
}

/** An invitation to this person's address, with this access. */
function inviting(given: Invitee['given']): (name: string) => Work['page'] {
  return (name) => ['/api/invitations', makeInvitee({ email: makeEmail(name), given })];
}

/** A save of this person as finance. */
function saving(name: string): Work['page'] {
  const member = workspaceMember({ email: makeEmail(name), person: null, role: 'finance' });
  return ['/api/members', { member, note: 'keeps the books' }, 'PUT'];
}

/** This refusal at every address. */
function toEach(error: string): unknown[] {
  return NAMES.map(() => [403, { error }]);
}

test.for([
  ['with a role', { role: 'member', access: {} }],
  ['with a role the workspace does not have', { role: 'R-9', access: {} }],
  ['with a role over the people of a team', { role: 'resources', access: {} }],
  ['again, with the access they have', null],
] as const)(
  'AC1: one who may add people but not give access is refused an invitation %s the same at every address',
  async ([, given]) => {
    const answers = await answersOver(['people.create'], inviting(given));
    assert.deepEqual(
      answers,
      answers.map(() => answers[0]),
    );
    assert.deepEqual(withoutHeaders(answers), toEach(MAY_NOT));
  },
);

test('AC2: one who may not give access is refused a save of it the same at every address', async () => {
  const answers = await answersOver(['people.create', 'people.change'], saving);
  assert.deepEqual(
    answers,
    answers.map(() => answers[0]),
  );
  assert.deepEqual(withoutHeaders(answers), toEach('You may not edit the people of this workspace'));
});

test('AC3: one who may give access is told that the owner’s is not changed, and that nobody changes their own', async () => {
  const error = 'The owner’s access is all of it and is not changed';
  const own = { error: 'Nobody changes their own access; the owner does' };
  const invited = withoutHeaders(await answersOver(EVERYTHING, inviting({ role: 'member', access: {} })));
  const saved = withoutHeaders(await answersOver(EVERYTHING, saving));
  assert.deepEqual(
    [invited[0], saved[0]],
    [
      [403, { error }],
      [403, { error }],
    ],
  );
  assert.deepEqual(
    [invited.at(-1), saved.at(-1)],
    [
      [403, own],
      [403, own],
    ],
  );
});
