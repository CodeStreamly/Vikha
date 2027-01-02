// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who is refused a workspace's agent key over HTTP, and how: a member who does not own it, whoever is not in it, and
 * whoever asks at the address of another one.
 *
 * @remarks
 * Each answer is compared whole with the one of an id no workspace has.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { wholeOf, withoutHeaders, type WholeAnswer } from '../authorizing.ts';
import { cameByName, openEntered, signedInAt, type EnteredCopy } from '../entering.ts';
import { makeEmail } from '../factories.ts';
import { ACME, enterAt, HOME, hostBrowser, QUILLBROOK, type HostBrowser } from '../hostBrowser.ts';
import { SERVER, sharedCopy, type SharedCopy } from '../sharedCopy.ts';
import { makeMembership } from '../switching.ts';

/** Every way the key is asked for. */
const METHODS = ['GET', 'POST', 'PUT', 'DELETE'] as const;

/** Where the key of the workspace with this id is asked for. */
const keyOf = (id: string): string => `/api/workspaces/${id}/agent-key`;

/** Acme's id, and one no workspace of the copy has. */
const [ACMES, NONE] = ['workspace-1', 'none-1'] as const;

/** What a workspace's key is answered by where there is none for the person. */
const GONE = { error: 'There is no such workspace, or you are not in it', kind: 'gone' };

/** What a member who does not own the workspace is answered. */
const NOT_OWNER = { error: "Only the workspace's owner manages its agent key", kind: 'notOwner' };

/** What is answered at a workspace's address over any other. */
const NOT_HERE = { error: 'You are not in the workspace at this address', reason: 'not-a-member' };

/** What this person, signed in, is answered to every way of asking for the key of the workspace with this id. */
async function answersTo({ app }: Pick<SharedCopy, 'app'>, who: string, id: string): Promise<WholeAnswer[]> {
  const answers: WholeAnswer[] = [];
  for (const method of METHODS) {
    const headers = { Host: SERVER, Cookie: `vikha_access=${who}-1` };
    const answer = await app.fetch(new Request(`https://${SERVER}${keyOf(id)}`, { method, headers }));
    answers.push(await wholeOf(answer));
  }
  return answers;
}

/** The same answer to every way of asking. */
function toEach(status: number, body: unknown): unknown[] {
  return METHODS.map(() => [status, body]);
}

/** What the browser is answered at this address to every way of asking for the key of the workspace with this id. */
async function askedAt(browser: HostBrowser, origin: string, id: string): Promise<unknown[]> {
  const answers: unknown[] = [];
  for (const method of METHODS) {
    const { status, body } = await browser.ask(`${origin}${keyOf(id)}`, { method });
    answers.push([status, body]);
  }
  return answers;
}

test.for(['lee', 'ola'])('AC1: %s, who is not in Acme, is answered over its key as over none', async (who) => {
  const copy = await sharedCopy();
  const [acmes, none] = [await answersTo(copy, who, ACMES), await answersTo(copy, who, NONE)];
  assert.deepEqual(acmes, none);
  assert.deepEqual([withoutHeaders(acmes), copy.keyLines()], [toEach(410, GONE), []]);
});

test.for(['invited', 'left'] as const)('AC1: Ola, %s and so not in Acme, is answered the same', async (state) => {
  const copy = await sharedCopy();
  const member = workspaceMember({ email: makeEmail('ola'), person: null, role: 'manager', state });
  await copy.members.keep(ACMES, { member, by: makeEmail('nadia'), note: '' });
  const [acmes, none] = [await answersTo(copy, 'ola', ACMES), await answersTo(copy, 'ola', NONE)];
  assert.deepEqual(acmes, none);
  assert.deepEqual(withoutHeaders(acmes), toEach(410, GONE));
});

/** A browser of this person by name, entered at this address; Priya is in Quillbrook alone. */
async function enteredAs(name: string, origin: string): Promise<HostBrowser> {
  const quillbrook = makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook', role: 'member' });
  const browser = await hostBrowser({}, { others: { [nameEmail('Priya')]: [quillbrook] } });
  await enterAt(browser, origin, name);
  return browser;
}

test.for([
  ['the copy’s own address', HOME, toEach(410, GONE)],
  ['Acme’s', ACME, toEach(403, NOT_HERE)],
] as const)(
  'AC1: Priya, who is not in Acme, is answered at %s over its key as over none',
  async ([, origin, expected]) => {
    const browser = await enteredAs('Priya', HOME);
    const [acmes, none] = [await askedAt(browser, origin, ACMES), await askedAt(browser, origin, NONE)];
    assert.deepEqual(acmes, none);
    assert.deepEqual(acmes, expected);
  },
);

test.for(['omar', 'dana'])(
  'AC2: %s, a member of Acme who does not own it, is told that its owner keeps the key',
  async (who) => {
    const copy = await sharedCopy();
    assert.deepEqual(withoutHeaders(await answersTo(copy, who, ACMES)), toEach(403, NOT_OWNER));
    assert.deepEqual(withoutHeaders(await answersTo(copy, who, NONE)), toEach(410, GONE));
    assert.deepEqual(copy.keyLines(), []);
  },
);

test.for([
  ['Ola, who owns Acme', 'Ola', QUILLBROOK, ACMES],
  ['Omar, a member of both', 'Omar', ACME, 'quill-1'],
  ['Priya, who is in Quillbrook alone', 'Priya', QUILLBROOK, ACMES],
] as const)(
  'AC3: %s, is answered at one address over the key of another workspace as over none',
  async ([, name, origin, id]) => {
    const browser = await enteredAs(name, origin);
    const [other, none] = [await askedAt(browser, origin, id), await askedAt(browser, origin, NONE)];
    assert.deepEqual(other, none);
    assert.deepEqual(other, toEach(403, NOT_HERE));
  },
);

/** A browser that entered by this name where names still open Quillbrook, and so at the copy's own address. */
async function enteredBeside(copy: EnteredCopy, name: string): Promise<HostBrowser> {
  const member = workspaceMember({ email: nameEmail(name), person: null, role: 'member' });
  await copy.named.first.members.keep('quill-1', { member, by: makeEmail('dana'), note: '' });
  return cameByName(copy, HOME, name);
}

/** The digest of the key kept in the copy; null for none. */
function keyKept({ served }: EnteredCopy): Promise<string | null> {
  return served.first().agentKeys.digest();
}

test.for(['Ola', 'Omar'])(
  'AC1: %s by name is answered as over none where Acme is entered by its owner’s account alone, and no key is set',
  async (name) => {
    const copy = await openEntered();
    const browser = await enteredBeside(copy, name);
    const [acmes, none] = [await askedAt(browser, HOME, ACMES), await askedAt(browser, HOME, NONE)];
    assert.deepEqual(acmes, none);
    assert.deepEqual([acmes, await keyKept(copy)], [toEach(410, GONE), null]);
  },
);

/** The statuses of reading Acme's key and of setting a first one in this browser, and whether one is kept after it. */
async function readAndSet(copy: EnteredCopy, browser: HostBrowser): Promise<unknown[]> {
  const read = await browser.ask(`${HOME}${keyOf(ACMES)}`);
  const made = await browser.ask(`${HOME}${keyOf(ACMES)}`, { method: 'POST' });
  return [read.status, made.status, (await keyKept(copy)) === null ? 'none' : 'kept'];
}

test('AC2: Ola by name reads the key of Acme, and sets one, while names still open it', async () => {
  const copy = await openEntered({ now: { isOnOwnMachine: true, audience: null } });
  const browser = await enteredBeside(copy, 'Ola');
  assert.deepEqual(await readAndSet(copy, browser), [200, 200, 'kept']);
});

test('AC3: Ola by her account reads the key of Acme, and sets one, where it is entered by that account alone', async () => {
  const copy = await openEntered();
  const browser = copy.browser();
  await signedInAt(browser, HOME);
  assert.deepEqual(await readAndSet(copy, browser), [200, 200, 'kept']);
});
