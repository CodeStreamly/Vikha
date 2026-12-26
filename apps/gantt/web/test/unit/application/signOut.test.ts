// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing out (#735, #645): the session ended at the server, then the list of the workspaces of whoever else is in the
 * browser, or the sign-in, told who is out; a refusal passed on as it came, and a try taken back that moves nothing.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OwnSession, PageSession } from '../../../src/application/session.ts';
import { SignOut } from '../../../src/application/signOut.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { makePress, makeSignedInPerson, makeTakenBack, makeWorkspaceRow } from '../../signingIn.ts';

/** Nobody signed in, where an account signs in. */
const NOBODY: PageSession = { person: null, ways: ['google'], names: [] };

/** Dana's session at the address of a workspace, the copy's own known. */
function makeDanasSession(over: Partial<OwnSession> = {}): OwnSession {
  return {
    ...NOBODY,
    person: makeSignedInPerson({ email: makeEmail('dana') }),
    copyAddress: 'https://vikha.local',
    ...over,
  };
}

/** The page's session, what is read of it at each turn, the last of them from then on, and what signing out answers. */
interface Given {
  readonly session?: OwnSession;
  readonly reads?: readonly [PageSession | Error, ...(PageSession | Error)[]];
  readonly refusals?: readonly (Error | null)[];
  readonly rows?: readonly WorkspaceRow[] | null;
}

/** The way out of a page, each request and each move of the page in `steps`. */
function makeOut({ session = makeDanasSession(), reads = [NOBODY], refusals = [], rows = null }: Given = {}) {
  const [steps, heard, left, answers]: [
    string[],
    ReturnType<typeof reporter>,
    (PageSession | Error)[],
    (Error | null)[],
  ] = [[], reporter(), [...reads], [...refusals]];
  const sessions = {
    read: () => {
      steps.push('read');
      const read = (left.length > 1 ? left.shift() : left[0]) ?? NOBODY;
      return read instanceof Error ? Promise.reject(read) : Promise.resolve(read);
    },
    signOut: () => {
      steps.push('sign out');
      const refusal = answers.shift() ?? null;
      return refusal === null ? Promise.resolve() : Promise.reject(refusal);
    },
  };
  const go = (url: string): void => void steps.push(`go ${url}`);
  const toSignIn = (who: string | null): void => void steps.push(`sign in, ${who ?? 'nobody named'} out`);
  const out = new SignOut({ sessions, reporter: heard, go, toSignIn }, session, () => rows);
  return { out, steps, reports: heard.reports };
}

/** Sign out, then once more after the first try came to nothing; what the first rejected with. */
async function leftTwice(out: SignOut): Promise<unknown> {
  const first: unknown = await out.leave(makePress()).catch((error: unknown) => error);
  await out.leave(makePress());
  return first;
}

void test('#735: with nobody else in the browser the page ends on the sign-in, told whose account is out', async () => {
  const { out, steps, reports } = makeOut();
  await out.leave(makePress());
  assert.deepEqual([steps, reports], [['sign out', 'read', 'sign in, dana@acme.example out'], []]);
});

void test('#735: one entered by a name has left the workspace open, by its name; nothing is named when it is not known', async () => {
  const session = makeDanasSession({ person: makeSignedInPerson({ email: null }) });
  const rows = [makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works', current: false }), makeWorkspaceRow()];
  const [known, unknown] = [makeOut({ session, rows }), makeOut({ session })];
  await known.out.leave(makePress());
  await unknown.out.leave(makePress());
  assert.deepEqual([known.steps.at(-1), unknown.steps.at(-1)], ['sign in, Acme out', 'sign in, nobody named out']);
});

void test('#735: another account left in the browser gets the list of its workspaces at the copy’s own address', async () => {
  const email = makeEmail('omar');
  const seen: string[][] = [];
  const others: PageSession[] = [
    { ...NOBODY, person: makeSignedInPerson({ name: 'Omar', email }) },
    { ...NOBODY, outsider: { email, why: 'You are not in this workspace' } },
    { ...NOBODY, waiting: { name: 'Omar', email, canAdd: true } },
  ];
  for (const other of others) {
    const { out, steps } = makeOut({ reads: [other] });
    await out.leave(makePress());
    seen.push(steps);
  }
  const led = ['sign out', 'read', 'go https://vikha.local/?pick=workspace'];
  assert.deepEqual(seen, [led, led, led]);
});

void test('#735: where the copy gives its workspaces no addresses the list is on the page’s own', async () => {
  const { copyAddress: _address, ...session } = makeDanasSession();
  const { out, steps } = makeOut({ session, reads: [{ ...NOBODY, person: makeSignedInPerson({ name: 'Omar' }) }] });
  await out.leave(makePress());
  assert.equal(steps.at(-1), 'go /?pick=workspace');
});

void test('#735: a refused sign-out, or one that got no answer, rejects with the very error, reported, and the page stays', async () => {
  const seen: unknown[] = [];
  const refusals = [new Error('The database is away'), new TypeError('Failed to fetch')];
  for (const refusal of refusals) {
    const { out, steps, reports } = makeOut({ refusals: [refusal] });
    const thrown: unknown = await out.leave(makePress()).catch((error: unknown) => error);
    seen.push([thrown === refusal, steps, reports]);
  }
  assert.deepEqual(seen, [
    [true, ['sign out'], [['The database is away', { action: 'sign out' }]]],
    [true, ['sign out'], [['Failed to fetch', { action: 'sign out' }]]],
  ]);
});

void test('#645: a try the person took back moves the page nowhere, and its failure is no fault to report', async () => {
  const [done, failed] = [makeOut(), makeOut({ refusals: [new Error('This operation was aborted')] })];
  await done.out.leave(makeTakenBack());
  await assert.rejects(failed.out.leave(makeTakenBack()), /aborted/u);
  assert.deepEqual([done.steps, failed.steps, failed.reports], [['sign out'], ['sign out'], []]);
});

void test('#645: a try taken back while it is read who is left moves the page nowhere either', async () => {
  const control = new AbortController();
  const steps: string[] = [];
  const sessions = {
    read: () => {
      control.abort();
      return Promise.resolve(NOBODY);
    },
    signOut: () => Promise.resolve(),
  };
  const moved = (): void => void steps.push('moved');
  const ports = { sessions, reporter: reporter(), go: moved, toSignIn: moved };
  await new SignOut(ports, makeDanasSession(), () => null).leave({ signal: control.signal });
  assert.deepEqual(steps, []);
});

void test('#645: tried again after a first try that ended the session unheard, it ends no other account’s', async () => {
  const lost = new TypeError('Failed to fetch');
  const omar = { ...NOBODY, person: makeSignedInPerson({ name: 'Omar', email: makeEmail('omar') }) };
  const [others, theirs] = [
    makeOut({ refusals: [lost], reads: [omar] }),
    makeOut({ refusals: [lost], reads: [makeDanasSession(), NOBODY] }),
  ];
  assert.deepEqual([(await leftTwice(others.out)) === lost, (await leftTwice(theirs.out)) === lost], [true, true]);
  assert.deepEqual(others.steps, ['sign out', 'read', 'read', 'go https://vikha.local/?pick=workspace']);
  assert.deepEqual(theirs.steps, ['sign out', 'read', 'sign out', 'read', 'sign in, dana@acme.example out']);
});

void test('#645: a session of the same name with another e-mail, or of another name with none, is another person’s', async () => {
  const lost = new TypeError('Failed to fetch');
  const [named, unnamed] = [
    makeSignedInPerson({ name: 'Dana', email: makeEmail('dana') }),
    { name: 'Dana', email: null },
  ];
  const pairs = [
    [named, { ...named, email: makeEmail('omar') }],
    [
      { ...named, ...unnamed },
      { ...named, name: 'Omar', email: null },
    ],
  ] as const;
  const seen: string[][] = [];
  for (const [person, left] of pairs) {
    const { out, steps } = makeOut({
      session: makeDanasSession({ person }),
      refusals: [lost],
      reads: [{ ...NOBODY, person: left }],
    });
    await leftTwice(out);
    seen.push(steps.slice(0, 3));
  }
  assert.deepEqual(seen, [
    ['sign out', 'read', 'read'],
    ['sign out', 'read', 'read'],
  ]);
});
