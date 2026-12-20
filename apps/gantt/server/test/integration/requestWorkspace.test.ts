// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every request is served from its workspace (#245, stage 1): Acme's copy, wired by its composition root over a real
 * PostgreSQL, with Quillbrook Studio planted beside it; a browser's `vikha_workspace` cookie names the workspace it
 * asks for, and is followed only where its person belongs.
 *
 * @remarks
 * Acme's person enters by name, as its owner. Acme's tasks are in its task copy (moved there from the folder an older
 * copy kept them in); Quillbrook has none, so a plan without Acme's tasks is Quillbrook's.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql } from 'kysely';
import { test } from 'vitest';
import { z } from 'zod';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { posted, toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { cookieHeader, cookiesSet } from '../signingIn.ts';
import { seedAcme, wiredCopy, type WiredCopy } from './acmeCopy.ts';
import { withMigrated } from './databases.ts';
import { plantQuillbrook, QUILLBROOK_MARKS } from './quillbrook.ts';

/** How long one run may take: a database made, migrated, filled and called a few times. */
const RUN = 60_000;

/** An Acme task's key: in Acme's task copy only. */
const ACME_TASK = '"AC-1"';

/** The person entered, as `POST /api/who` answers. */
const ENTERED = z.object({ person: z.object({ email: z.string() }) });

/** Acme's copy with Quillbrook beside it, and its person entered by name: their cookie and email. */
interface Entered {
  readonly copy: WiredCopy;
  /** The two workspaces' ids. */
  readonly ids: { readonly acme: string; readonly quillbrook: string };
  readonly cookie: string;
  readonly email: string;
}

/** What a request answered: its status and its body. */
interface Answer {
  readonly status: number;
  readonly body: string;
}

/** Plant Quillbrook beside the wired copy and enter Acme by name. */
async function entered(copy: WiredCopy): Promise<Entered> {
  const acme = copy.services.workspace.held()?.id ?? '';
  await seedAcme(copy.db, acme);
  const quillbrook = (await plantQuillbrook(copy.db)).id;
  const answer = await copy.app.fetch(posted('/api/who', { name: 'Dana' }));
  const cookie = cookieHeader(cookiesSet(answer.headers.get('set-cookie') ?? ''));
  const { email } = ENTERED.parse(await answer.json()).person;
  return { copy, ids: { acme, quillbrook }, cookie, email };
}

/**
 * Send the request as the person entered, their browser asking for this workspace: its `vikha_workspace` cookie
 * replaced (none: the one entering set, if any).
 */
async function asking(on: Entered, workspace: string | null, request: Request): Promise<Answer> {
  const headers = new Headers(request.headers);
  const others = on.cookie.split('; ').filter((pair) => !pair.startsWith('vikha_workspace='));
  headers.set('Cookie', workspace === null ? on.cookie : [...others, `vikha_workspace=${workspace}`].join('; '));
  const answer = await on.copy.app.fetch(new Request(request, { headers }));
  return { status: answer.status, body: await answer.text() };
}

/** A JSON PUT to the copy. */
function put(path: string, value: unknown): Request {
  const body = JSON.stringify(value);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)) };
  return toCopy(path, { method: 'PUT', body, headers });
}

/** Whether the body holds anything only Quillbrook holds, or its id. */
function holdsQuillbrook(body: string, id: string): boolean {
  return [...QUILLBROOK_MARKS, id].some((mark) => body.toLowerCase().includes(mark));
}

/** The settings both workspaces keep, by name. */
async function mottos(on: Entered): Promise<Record<string, unknown>> {
  const read = async (id: string): Promise<unknown> =>
    (await workspaceStores(on.copy.db, scopeFor(id)).settings.read())?.settings ?? null;
  return { acme: await read(on.ids.acme), quillbrook: await read(on.ids.quillbrook) };
}

/** One run over a throwaway database with Acme entered, the copy's own connections closed after it. */
function withEntered<T>(body: (on: Entered) => Promise<T>): Promise<T> {
  return withMigrated(async (_db, url) => {
    const copy = await wiredCopy(url);
    try {
      return await body(await entered(copy));
    } finally {
      await copy.db.destroy();
    }
  });
}

/** The person kept in Quillbrook as a manager in this state, as Quillbrook's owner keeps them. */
async function joinQuillbrook(on: Entered, state: 'active' | 'invited' | 'left'): Promise<void> {
  const member = workspaceMember({ email: on.email, person: null, role: 'manager', state });
  await new DbMembers(on.copy.db).keep(on.ids.quillbrook, { member, by: makeEmail('zora'), note: 'Quillbrook hire' });
}

/** The person put on Quillbrook's team by their email, with no member's row: the rights guard lets them in. */
async function onQuillbrookTeam(on: Entered): Promise<void> {
  const team = JSON.stringify({ person: [{ name: 'Dana', account: 'quillbrook-dana', email: on.email }] });
  await sql`UPDATE workspaces SET settings = settings || jsonb_build_object('team', ${team}::jsonb)
    WHERE id = ${on.ids.quillbrook}::uuid`.execute(on.copy.db);
}

/** The reads of the plan, the settings and the workspace, as the person asking for this workspace. */
async function readAll(on: Entered, workspace: string | null): Promise<Answer[]> {
  const paths = ['/api/plan', '/api/settings', '/api/workspace', '/api/members'];
  return Promise.all(paths.map((path) => asking(on, workspace, toCopy(path))));
}

test(
  'AC5: a cookie naming a workspace its person does not belong to is served their own, and nothing of that one',
  async () => {
    const run = await withEntered(async (on) => {
      const named = await readAll(on, on.ids.quillbrook);
      const malformed = await readAll(on, 'not-a-workspace');
      const saved = await asking(
        on,
        on.ids.quillbrook,
        put('/api/settings', { settings: { motto: 'Ours' }, version: null }),
      );
      return {
        statuses: [...named, ...malformed, saved].map((answer) => answer.status),
        leaks: [...named, ...malformed].filter((answer) => holdsQuillbrook(answer.body, on.ids.quillbrook)).length,
        ownTasks: [named[0]?.body.includes(ACME_TASK), malformed[0]?.body.includes(ACME_TASK)],
        mottos: await mottos(on),
      };
    });
    assert.deepEqual(run, {
      statuses: [200, 200, 200, 200, 200, 200, 200, 200, 200],
      leaks: 0,
      ownTasks: [true, true],
      mottos: { acme: { motto: 'Ours' }, quillbrook: { motto: 'Quillbrook motto' } },
    });
  },
  RUN,
);

test(
  "AC2: a person in both workspaces whose cookie names Quillbrook gets Quillbrook's plan, settings and workspace, and none of Acme's",
  async () => {
    const run = await withEntered(async (on) => {
      await joinQuillbrook(on, 'active');
      await asking(on, null, put('/api/settings', { settings: { motto: 'Acme motto' }, version: null }));
      const [plan, settings, workspace] = await readAll(on, on.ids.quillbrook);
      const [acmePlan, acmeSettings, acmeWorkspace] = await readAll(on, null);
      return {
        quillbrook: [plan?.body.includes(ACME_TASK), settings?.body.includes('Quillbrook motto')],
        acme: [acmePlan?.body.includes(ACME_TASK), acmeSettings?.body.includes('Acme motto')],
        acmeSeen: [plan, settings, workspace].some((answer) => answer?.body.includes('Acme motto') === true),
        names: [workspace?.body.includes('Quillbrook Studio'), acmeWorkspace?.body.includes('Quillbrook')],
      };
    });
    assert.deepEqual(run, { quillbrook: [false, true], acme: [true, true], acmeSeen: false, names: [true, false] });
  },
  RUN,
);

test(
  "a person's rights are their rights in the workspace the request is served from: Quillbrook's manager may not save its settings",
  async () => {
    const run = await withEntered(async (on) => {
      await joinQuillbrook(on, 'active');
      const saved = await asking(
        on,
        on.ids.quillbrook,
        put('/api/settings', { settings: { motto: 'Ours' }, version: null }),
      );
      return { saved: saved.status, mottos: await mottos(on) };
    });
    assert.deepEqual(run, { saved: 403, mottos: { acme: null, quillbrook: { motto: 'Quillbrook motto' } } });
  },
  RUN,
);

test(
  'a person who left Quillbrook is served their own workspace again, whatever their cookie names',
  async () => {
    const run = await withEntered(async (on) => {
      await joinQuillbrook(on, 'left');
      const [plan, settings, workspace] = await readAll(on, on.ids.quillbrook);
      return [plan, settings, workspace].map((answer) => holdsQuillbrook(answer?.body ?? '', on.ids.quillbrook));
    });
    assert.deepEqual(run, [false, false, false]);
  },
  RUN,
);

test(
  'AC5: a person invited to Quillbrook and not in yet is served their own workspace, whatever their cookie names',
  async () => {
    const run = await withEntered(async (on) => {
      await joinQuillbrook(on, 'invited');
      const read = await readAll(on, on.ids.quillbrook);
      return read.map((answer) => [answer.status, holdsQuillbrook(answer.body, on.ids.quillbrook)]);
    });
    assert.deepEqual(run, [
      [200, false],
      [200, false],
      [200, false],
      [200, false],
    ]);
  },
  RUN,
);

test(
  "AC2: a person on Quillbrook's team with no member's row is served Quillbrook when their cookie names it",
  async () => {
    const run = await withEntered(async (on) => {
      await onQuillbrookTeam(on);
      const [plan, settings] = await readAll(on, on.ids.quillbrook);
      return [plan?.status, plan?.body.includes(ACME_TASK), settings?.body.includes('Quillbrook motto')];
    });
    assert.deepEqual(run, [200, false, true]);
  },
  RUN,
);
