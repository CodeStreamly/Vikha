// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An AI agent answers from the workspace its connection was allowed for (#245, AC6): Acme's copy over a real PostgreSQL
 * with Quillbrook Studio beside it, Dana the owner of the one and a manager in the other, a client she allows in either
 * on the consent page, and each workspace's own agent key.
 *
 * @remarks
 * Acme's tasks are in its task copy and Quillbrook shows none, so a plan with the title of Acme's task, `Site launched`,
 * is Acme's; a task's key tells nothing, since what Quillbrook decided about its problems names the same one.
 * `Quillbrook launch` is what Quillbrook's payments are for. The copy is on its own machine; whose agent runs its
 * updates is asked of the same copy on a server, since on its own machine an agent of any workspace does. The releases
 * are never asked: their sender refuses, as with no network.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { authorizeQuery, callWith, exchangeFields, posted, toCopy, tokenRequest } from '../authorizing.ts';
import { makeUnaddressedRow } from '../lettingIn.ts';
import { CALLBACK } from '../factories.ts';
import { eventsClient } from '../asking.ts';
import { firstOf } from '../following.ts';
import { ACME_KEY } from './acmeCopy.ts';
import { ANSWERS, PAIR } from './agentGrants.ts';
import { asking, joinQuillbrook, withEntered, type Entered } from './enteredCopy.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

/** How long one run may take: a database made, migrated, filled and called a few times. */
const RUN = 60_000;

/** The Acme Agent registered with the copy: its id. */
async function registered(on: Entered): Promise<string> {
  const registration = { client_name: 'Acme Agent', redirect_uris: [CALLBACK] };
  const { body } = await asking(on, null, posted('/mcp/register', registration));
  return ANSWERS.registered.parse(JSON.parse(body)).client_id;
}

/** The request the client opens the consent window with. */
function requestOf(client: string): string {
  return authorizeQuery({ client_id: client, code_challenge: PAIR.challenge });
}

/** The client's tokens once Dana allowed it in this workspace, the page open on that one. */
async function allowedIn(on: Entered, client: string, at: { workspace: string; open: string }) {
  const answer = { request: requestOf(client), answer: 'allow', rights: 'propose', workspace: at.workspace };
  const { body } = await asking(on, at.open, posted('/mcp/consent', answer));
  const code = new URL(ANSWERS.allowed.parse(JSON.parse(body)).redirect).searchParams.get('code') ?? '';
  const fields = exchangeFields({ client_id: client, code, code_verifier: PAIR.verifier });
  return ANSWERS.tokens.parse(JSON.parse((await asking(on, at.open, tokenRequest(fields))).body));
}

/** Whose plan the agent reads with this credential, the browser's cookie naming this workspace; the status when refused. */
async function planOf(on: Entered, credential: string, open: string | null = null): Promise<string | number> {
  const { status, body } = await asking(on, open, callWith(credential, 'read_plan'));
  if (status !== 200) return status;
  const [isAcme, isQuillbrook] = [body.includes('Site launched'), body.includes('Quillbrook launch')];
  return isAcme && !isQuillbrook ? 'Acme' : !isAcme && isQuillbrook ? 'Quillbrook' : 'neither';
}

/** Dana in both workspaces with one client allowed in each, each time from the other's page. */
async function connectedTwice(on: Entered) {
  await joinQuillbrook(on, 'active');
  const { acme, quillbrook } = on.ids;
  const client = await registered(on);
  const inQuillbrook = await allowedIn(on, client, { workspace: quillbrook, open: acme });
  const inAcme = await allowedIn(on, client, { workspace: acme, open: quillbrook });
  return { client, inAcme, inQuillbrook };
}

test(
  'AC6: the consent window lists the workspaces the person belongs to, the one open on the page chosen first',
  async () => {
    const run = await withEntered(async (on) => {
      const path = `/mcp/consent?${requestOf(await registered(on))}`;
      const before = await asking(on, on.ids.quillbrook, toCopy(path));
      await joinQuillbrook(on, 'active');
      const after = await asking(on, on.ids.quillbrook, toCopy(path));
      const acme = { id: on.ids.acme, name: 'Workspace' };
      const quillbrook = { id: on.ids.quillbrook, name: 'Quillbrook Studio' };
      const client = { name: 'Acme Agent', host: 'localhost:4100' };
      const shown = { client, person: { name: 'Dana', email: null } };
      const places = [
        makeUnaddressedRow({ ...acme, person: 'Dana' }),
        makeUnaddressedRow({ ...quillbrook, person: 'Dana', role: 'manager' }),
      ];
      return {
        given: [before, after].map((answer): unknown => JSON.parse(answer.body)),
        expected: [
          { ...shown, workspaces: [acme], workspace: acme.id, places: places.slice(0, 1) },
          { ...shown, workspaces: [acme, quillbrook], workspace: quillbrook.id, places },
        ],
      };
    });
    assert.deepEqual(run.given, run.expected);
  },
  RUN,
);

test(
  'AC6: an agent answers from the workspace its connection was allowed for, whichever is open on the page',
  async () => {
    const plans = await withEntered(async (on) => {
      const { inAcme, inQuillbrook } = await connectedTwice(on);
      const opens = [null, on.ids.acme, on.ids.quillbrook];
      return {
        acme: await Promise.all(opens.map((open) => planOf(on, inAcme.access_token, open))),
        quillbrook: await Promise.all(opens.map((open) => planOf(on, inQuillbrook.access_token, open))),
      };
    });
    assert.deepEqual(plans, {
      acme: ['Acme', 'Acme', 'Acme'],
      quillbrook: ['Quillbrook', 'Quillbrook', 'Quillbrook'],
    });
  },
  RUN,
);

test(
  'AC6: a refreshed connection stays in its workspace, and Settings tells its person so in their other one too',
  async () => {
    const run = await withEntered(async (on) => {
      await joinQuillbrook(on, 'active');
      const client = await registered(on);
      const first = await allowedIn(on, client, { workspace: on.ids.quillbrook, open: on.ids.acme });
      const fields = { grant_type: 'refresh_token', client_id: client, refresh_token: first.refresh_token };
      const next = ANSWERS.tokens.parse(JSON.parse((await asking(on, on.ids.acme, tokenRequest(fields))).body));
      const listed = await asking(on, on.ids.acme, toCopy('/api/connections'));
      const { clients } = ANSWERS.listed.parse(JSON.parse(listed.body));
      return [await planOf(on, next.access_token, on.ids.acme), clients.map(({ places }) => places)];
    });
    const places = [
      { name: 'Workspace', rights: null },
      { name: 'Quillbrook Studio', rights: 'propose' },
    ];
    assert.deepEqual(run, ['Quillbrook', [places]]);
  },
  RUN,
);

test(
  'AC6: a person removed from a workspace ends its connection at the next call, and their other one goes on',
  async () => {
    const run = await withEntered(async (on) => {
      const { inAcme, inQuillbrook } = await connectedTwice(on);
      await joinQuillbrook(on, 'left');
      return [await planOf(on, inQuillbrook.access_token), await planOf(on, inAcme.access_token)];
    });
    assert.deepEqual(run, [401, 'Acme']);
  },
  RUN,
);

test(
  'AC6: a deleted workspace ends its connections, and those of the other go on, though the client registered in it',
  async () => {
    const run = await withEntered(async (on) => {
      const { client, inAcme, inQuillbrook } = await connectedTwice(on);
      const gone = await asking(on, on.ids.acme, posted('/api/workspace/delete', { name: 'Workspace' }));
      const fields = { grant_type: 'refresh_token', client_id: client, refresh_token: inAcme.refresh_token };
      const refreshed = await asking(on, null, tokenRequest(fields));
      const plans = [await planOf(on, inAcme.access_token), await planOf(on, inQuillbrook.access_token)];
      const open = on.ids.quillbrook;
      const again = await allowedIn(on, await registered(on), { workspace: open, open });
      return [gone.status, refreshed.status, ...plans, await planOf(on, again.access_token)];
    });
    assert.deepEqual(run, [204, 400, 401, 'Quillbrook', 'Quillbrook']);
  },
  RUN,
);

test(
  'AC6: a person allows no client in a workspace they do not belong to, and must say which of several they mean',
  async () => {
    const run = await withEntered(async (on) => {
      const answer = { request: requestOf(await registered(on)), answer: 'allow', rights: 'read' };
      const allow = async (over: object): Promise<unknown[]> => {
        const { status, body } = await asking(on, on.ids.quillbrook, posted('/mcp/consent', { ...answer, ...over }));
        return [status, JSON.parse(body) as unknown];
      };
      const stranger = await allow({ workspace: on.ids.quillbrook });
      await joinQuillbrook(on, 'active');
      return [stranger, await allow({})];
    });
    assert.deepEqual(run, [
      [403, { error: 'You are not in this workspace', redirect: null }],
      [400, { error: 'Choose the workspace the client may work in', redirect: null }],
    ]);
  },
  RUN,
);

test(
  'AC6: each workspace’s agent key answers from that workspace, by tools and by the plan’s events',
  async () => {
    const run = await withEntered(async (on) => {
      const fetch = async (request: Request): Promise<Response> => on.copy.app.fetch(request);
      const cursor = Buffer.from('2026-01-01', 'utf8').toString('base64url');
      const events = await eventsClient(fetch, on.planted.key);
      const [heard] = await firstOf(await events.subscribe({ name: 'procurement.added', delivery: 'poll', cursor }));
      return [await planOf(on, ACME_KEY), await planOf(on, on.planted.key), heard.data['summary']];
    });
    assert.deepEqual(run, ['Acme', 'Quillbrook', 'Quillbrook fee']);
  },
  RUN,
);

test(
  'AC6: the copy’s updates are run by an agent of its first workspace only',
  async () => {
    const asked = await withEntered(async (on) => {
      const { key } = on.planted;
      const calls = [callWith(key, 'read_updates'), callWith(key, 'start_update', { version: '9.9.9' })];
      const answers = await Promise.all(
        [...calls, callWith(ACME_KEY, 'read_updates')].map(async (call) => on.copy.online.fetch(call)),
      );
      const bodies = await Promise.all(answers.map((answer) => answer.text()));
      return bodies.map((body) => body.includes("The copy's updates belong to its first workspace"));
    });
    assert.deepEqual(asked, [true, true, false]);
  },
  RUN,
);
