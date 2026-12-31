// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the changes through the use case: changes heard while a mark is read are read once more, together; a
 * workspace's settings being kept are waited for; one who stops, or stopped already, is told nothing more; a workspace
 * deleted is the end for whoever follows it.
 */
import assert from 'node:assert/strict';
import type { Dismissal } from '@vikha/domain';
import { test, vi } from 'vitest';
import type { Built } from '../../src/domain/seen.ts';
import { followedOver, MemoryFeed } from '../changing.ts';
import { openKeptCopy } from '../copying.ts';
import { makeAccess, makeCodePlace } from '../access.ts';
import { makeDismissed } from '../decisions.ts';
import { makeKeySet, MemoryAgentKeys } from '../agentKeys.ts';
import {
  makeAuthorizationAsk,
  makeEmail,
  makeGrant,
  makeGrantPerson,
  makeRegistration,
  makeTokenAsk,
  RESOURCE,
} from '../factories.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { makeRights } from '../rights.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';

/** One who holds no mark and sees everything. */
const OWNER = { rights: () => Promise.resolve(OWNERS_RIGHTS), email: null, held: null };

test('changes heard while a mark is being read are read once more after it, together', async () => {
  const [feed, over] = [new MemoryFeed(), await services(folder(), new KeptReports())];
  const [built, reads] = [{ plan: makeEmptyPlan(), notes: [] }, [] as ((built: Built) => void)[]];
  const last = (): Promise<Built> => new Promise((resolve) => reads.push(resolve));
  vi.spyOn(over.plan, 'last').mockImplementation(last);
  const { changes } = followedOver(over, feed);
  const stop = new AbortController();
  const marks = changes.marks(OWNER, stop.signal);
  const first = marks.next();
  while (reads.length < 1) await Promise.resolve();
  feed.tell('workspace-1');
  feed.tell('workspace-1');
  reads[0]?.(built);
  const second = (await first, marks.next());
  while (reads.length < 2) await Promise.resolve();
  reads[1]?.({ ...built, notes: ['Priorities not read'] });
  const isAnother = (await second).value !== (await first).value;
  const third = marks.next();
  stop.abort();
  assert.deepEqual([isAnother, await third, reads.length], [true, { done: true, value: undefined }, 2]);
});

test('a change of the workspace heard before this server holds it is read once it does', async () => {
  const { copy, store } = await openKeptCopy();
  const [feed, over] = [new MemoryFeed(), await services(folder(), new KeptReports())];
  const { changes } = followedOver({ ...over, workspace: copy }, feed);
  const keeping = Promise.withResolvers<null>();
  const change = store.change.bind(store);
  store.change = async (...changing) => {
    const after = await change(...changing);
    feed.tell('workspace-1');
    await keeping.promise;
    return after;
  };
  const stop = new AbortController();
  const marks = changes.marks(OWNER, stop.signal);
  await marks.next();
  const entry = { by: makeEmail(), comment: '', summary: 'Renamed' };
  const kept = copy.edit((workspace) => ({ ...workspace, name: 'Lumen Works' }), entry);
  const told = marks.next();
  await new Promise(setImmediate);
  keeping.resolve(null);
  await kept;
  const after = changes.marks(OWNER, stop.signal);
  const now = await after.next();
  stop.abort();
  assert.equal((await told).value, now.value);
});

test('AC3: a client let in, given other rights and disconnected each give another mark; its calls give none', async () => {
  const [feed, { access, tokens, connections }] = [new MemoryFeed(), makeAccess()];
  const { changes } = followedOver({ ...(await services(folder(), new KeptReports())), connections }, feed);
  const stop = new AbortController();
  const now = async (): Promise<string | null | undefined> =>
    (await changes.marks(OWNER, stop.signal).next()).value ?? null;
  const marks = [await now()];
  await access.register(makeRegistration());
  await access.allow(await access.check(makeAuthorizationAsk(), RESOURCE), [makeCodePlace()]);
  await tokens.exchange(makeTokenAsk());
  marks.push(await now());
  await tokens.called(makeGrant());
  marks.push(await now());
  await connections.change('client-2', 'propose');
  marks.push(await now());
  await connections.revoke('client-2');
  marks.push(await now());
  stop.abort();
  const [none, letIn, called, proposing, gone] = marks;
  assert.deepEqual([letIn === called, gone === none, new Set([none, letIn, proposing]).size], [true, true, 3]);
});

test('AC6: a person’s open page is told of the client they let in, and not of one somebody else did', async () => {
  const [feed, { access, tokens, connections }] = [new MemoryFeed(), makeAccess()];
  const { changes } = followedOver({ ...(await services(folder(), new KeptReports())), connections }, feed);
  const stop = new AbortController();
  const member = { rights: () => Promise.resolve(makeRights({ role: 'member' })), held: null };
  const nowOf = async (name: string): Promise<unknown> =>
    (await changes.marks({ ...member, email: makeEmail(name) }, stop.signal).next()).value;
  const before = [await nowOf('dana'), await nowOf('omar')];
  await access.register(makeRegistration());
  const asked = await access.check(makeAuthorizationAsk(), RESOURCE);
  await access.allow(asked, [makeCodePlace({ person: makeGrantPerson() })]);
  await tokens.exchange(makeTokenAsk());
  const after = [await nowOf('dana'), await nowOf('omar')];
  stop.abort();
  assert.deepEqual([after[0] === before[0], after[1] === before[1]], [false, true]);
});

/** Marks of the copy Nadia owns over these keys, for whoever has this email and every right the owner has. */
async function makeKeyFollowed(keys: MemoryAgentKeys, email: string) {
  const { copy } = await openKeptCopy({ settings: makeWorkspaceSettings({ owner: makeEmail('nadia') }) });
  const over = { ...(await services(folder(), new KeptReports())), workspace: copy, agentKeys: keys };
  const [stop, { changes, feed }] = [new AbortController(), followedOver(over)];
  return { marks: changes.marks({ ...OWNER, email }, stop.signal), feed, stop };
}

test('the owner’s open page is told of a key issued, replaced and removed, each time once', async () => {
  const keys = new MemoryAgentKeys();
  const { marks, feed, stop } = await makeKeyFollowed(keys, makeEmail('nadia'));
  const told = [(await marks.next()).value];
  const acts = [
    () => keys.add('sha:1', makeKeySet()),
    () => keys.replace('sha:2', makeKeySet(), 'mark-1'),
    () => keys.drop(makeKeySet().line, 'mark-2'),
  ];
  for (const act of acts) {
    await act();
    feed.tell('workspace-1');
    told.push((await marks.next()).value);
  }
  stop.abort();
  const [none, issued, replaced, removed] = told;
  assert.deepEqual([new Set([none, issued, replaced]).size, removed === none], [3, true]);
});

test('for anybody but the owner the key is not read, whatever rights they have, so its changes tell them nothing', async () => {
  const keys = new MemoryAgentKeys();
  keys.kept = () => Promise.reject(new Error('the key was read'));
  const { marks, feed, stop } = await makeKeyFollowed(keys, makeEmail('omar'));
  const first = await marks.next();
  await keys.add('sha:1', makeKeySet());
  feed.tell('workspace-1');
  const next = marks.next();
  await new Promise(setImmediate);
  stop.abort();
  assert.deepEqual([first.done, await next], [false, { done: true, value: undefined }]);
});

test('one who stopped before the first mark is told nothing and hears no more', async () => {
  const [feed, over] = [new MemoryFeed(), await services(folder(), new KeptReports())];
  const marks = followedOver(over, feed).changes.marks(OWNER, AbortSignal.abort());
  assert.deepEqual([await marks.next(), feed.followers], [{ done: true, value: undefined }, 0]);
});

test('a mark is made of the problems of the team’s day, as the plan’s answer is', async () => {
  const [feed, over] = [new MemoryFeed(), await services(folder(), new KeptReports())];
  const late = makeMilestone({ due: '2026-12-01', status: 'In Progress', cat: 'progress' });
  const asker = { ...OWNER, rights: () => Promise.resolve(makeRights(ROLE_TEMPLATES.member)) };
  const markOf = async (dismissed: Dismissal[]): Promise<unknown> => {
    vi.spyOn(over.plan, 'last').mockResolvedValue({ plan: makeEmptyPlan({ items: [late], dismissed }), notes: [] });
    return (await followedOver(over, feed).changes.marks(asker, new AbortController().signal).next()).value;
  };
  assert.notEqual(await markOf([]), await markOf([makeDismissed()]));
});

test('one who may not follow is told so once, and that is the end', async () => {
  const [feed, over] = [new MemoryFeed(), await services(folder(), new KeptReports())];
  const refused = { rights: (): Promise<null> => Promise.resolve(null), email: null, held: 'a.b' };
  const marks = followedOver(over, feed).changes.marks(refused, new AbortController().signal);
  assert.deepEqual(
    [await marks.next(), await marks.next(), feed.followers],
    [{ done: false, value: null }, { done: true, value: undefined }, 0],
  );
});

test('a workspace deleted is the end for one who follows it, and for one who comes after', async () => {
  const { copy } = await openKeptCopy();
  const [feed, over] = [new MemoryFeed(), await services(folder(), new KeptReports())];
  const { changes } = followedOver({ ...over, workspace: copy }, feed);
  const stop = new AbortController();
  const marks = changes.marks(OWNER, stop.signal);
  await marks.next();
  await copy.remove({ by: 'copy key', name: copy.held()?.name ?? '' });
  feed.tell('workspace-1');
  const told = [await marks.next(), await marks.next()];
  const after = changes.marks(OWNER, stop.signal);
  const end = [
    { done: false, value: null },
    { done: true, value: undefined },
  ];
  assert.deepEqual([told, [await after.next(), await after.next()], feed.followers], [end, end, 0]);
});
