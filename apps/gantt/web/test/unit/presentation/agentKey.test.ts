// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent key's part of Settings (#417): there on its owner's page alone, the state after an act drawn before the act
 * is answered, the key itself only in that answer, a refusal told to GanttApp and a failure told as not known.
 *
 * @remarks
 * Each act names the key the person saw drawn. After a refusal or a failure the state is read again and drawn, GanttApp's
 * reason over it (`agentKeyReason.test.ts` presses its rows).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AgentKeyState } from '@vikha/domain';
import type { AgentKeyHost } from '../../../../design-system/index.d.ts';
import { AgentKeyRefusedError } from '../../../src/application/agentKey.ts';
import { ConnectionsKeeper } from '../../../src/application/connections.ts';
import { NoAccessError } from '../../../src/application/noAccess.ts';
import { openAgentKey } from '../../../src/presentation/agentKey.ts';
import { openConnectionsPart } from '../../../src/presentation/connections.ts';
import { fakeConnections, makeConnection, makeSigning } from '../../connecting.ts';
import { reporter } from '../../fixtures.ts';
import { fakeKeys, makeKeptState, makeKeyState } from '../../keys.ts';

/** The part of a page over this source, for this workspace, and the state each draw of it showed. */
function makePart(source = fakeKeys(), workspace: string | null = 'acme-1') {
  const [seen, drawn] = [reporter(), [] as (string | null)[]];
  const redraw = (): void => {
    drawn.push(here.props().agentKey?.state ?? null);
  };
  const deps = { source, workspace, reporter: seen, redraw };
  const here = openAgentKey(deps);
  return { here, source, seen, drawn, deps };
}

/** The host the part gives now. */
function hostOf({ here }: Pick<ReturnType<typeof makePart>, 'here'>): AgentKeyHost {
  const { agentKey } = here.props();
  assert.ok(agentKey);
  return agentKey;
}

void test('there is no part until the state is in, then the page is drawn with it', async () => {
  const part = makePart();
  const before = part.here.props();
  await part.here.opened;
  const { state, set, address, mark } = hostOf(part);
  assert.deepEqual([before, part.drawn, part.source.calls], [{}, ['none'], ['read acme-1']]);
  assert.deepEqual({ state, set, address, mark }, makeKeyState());
});

void test('on the page of anybody but the owner there is no part, and nothing is asked', async () => {
  const { here, source, drawn } = makePart(fakeKeys(), null);
  await here.opened;
  await here.again();
  assert.deepEqual([here.props(), source.calls, drawn], [{}, [], []]);
});

void test('#762: an act answers the key and the mark it is kept under, the state after it drawn by then with that mark and no key', async () => {
  const part = makePart();
  await part.here.opened;
  const issued = await hostOf(part).onIssue();
  const kept = hostOf(part);
  assert.deepEqual([issued, kept.state, kept.set], [{ key: 'key-1', mark: 'mark-1' }, 'kept', makeKeptState().set]);
  assert.deepEqual(['key' in kept, kept.mark], [false, 'mark-1']);
  assert.deepEqual(await kept.onReplace(), { key: 'key-1', mark: 'mark-2' });
  await hostOf(part).onRemove();
  assert.deepEqual(part.drawn, ['none', 'kept', 'kept', 'none']);
  assert.deepEqual(part.source.calls, ['read acme-1', 'issue acme-1', 'replace acme-1 mark-1', 'remove acme-1 mark-2']);
});

void test('a key changed meanwhile is told as it is and not reported; the state is read again and drawn first', async () => {
  const part = makePart();
  await part.here.opened;
  part.source.state = makeKeptState();
  part.source.issue = () => Promise.reject(new AgentKeyRefusedError('changed', 'It changed'));
  await assert.rejects(hostOf(part).onIssue(), { kind: 'changed', message: 'It changed' });
  assert.deepEqual([part.drawn, part.seen.reports], [['none', 'kept'], []]);
  assert.deepEqual([part.source.calls, hostOf(part).state], [['read acme-1', 'read acme-1'], 'kept']);
});

void test('pressed again on what was drawn, the act names the key seen there, and each refusal draws the state anew', async () => {
  const part = makePart(fakeKeys(makeKeptState()));
  await part.here.opened;
  const [host, marks] = [hostOf(part), [] as (string | null)[]];
  part.source.state = makeKeptState({ mark: 'mark-2' });
  part.source.replace = (_id, seen) => {
    marks.push(seen);
    return Promise.reject(new AgentKeyRefusedError('changed', 'It changed'));
  };
  await assert.rejects(host.onReplace(), { kind: 'changed' });
  const once = [...part.drawn];
  await assert.rejects(host.onReplace(), { kind: 'changed' });
  await assert.rejects(hostOf(part).onReplace(), { kind: 'changed' });
  assert.deepEqual(
    [once, part.drawn, marks],
    [['kept', 'kept'], Array<string>(4).fill('kept'), ['mark-1', 'mark-1', 'mark-2']],
  );
});

for (const error of [
  new AgentKeyRefusedError('notOwner', 'Not yours'),
  new AgentKeyRefusedError('gone', 'Deleted'),
  new NoAccessError('Enter first'),
]) {
  void test(`«${error.message}» is told as it is while the part still stands, nothing read or reported`, async () => {
    const part = makePart();
    await part.here.opened;
    part.source.remove = () => Promise.reject(error);
    await assert.rejects(hostOf(part).onRemove(), error);
    assert.deepEqual([part.drawn, part.source.calls, part.seen.reports], [['none'], ['read acme-1'], []]);
  });
}

void test('a failure gives no reason, since what was done is not known: it is reported, the state read and drawn', async () => {
  const part = makePart();
  await part.here.opened;
  part.source.state = makeKeptState();
  const failure = new Error('Failed to fetch');
  part.source.issue = () => Promise.reject(failure);
  await assert.rejects(hostOf(part).onIssue(), { message: '', cause: failure });
  assert.deepEqual([part.drawn, hostOf(part).state], [['none', 'kept'], 'kept']);
  assert.deepEqual(part.seen.reports, [['Failed to fetch', { action: 'change the agent key' }]]);
});

void test('read again, the part goes once the person owns the workspace no more, and is not asked for after', async () => {
  const part = makePart();
  await part.here.opened;
  part.source.read = () => Promise.reject(new AgentKeyRefusedError('notOwner', 'Not yours'));
  await part.here.again();
  const after = part.here.props();
  part.source.read = () => Promise.resolve(makeKeyState());
  await part.here.again();
  assert.deepEqual([after, part.here.props(), part.drawn, part.seen.reports], [{}, {}, ['none', null], []]);
});

void test('a read that fails is reported and leaves the state as it was', async () => {
  const part = makePart();
  await part.here.opened;
  part.source.read = () => Promise.reject(new Error('Down'));
  await part.here.again();
  assert.equal(hostOf(part).state, 'none');
  assert.deepEqual(part.seen.reports, [['Down', { action: 'read the agent key' }]]);
});

void test('a read begun before an act was answered does not undo what the act did', async () => {
  const part = makePart();
  await part.here.opened;
  let answerLate = (): void => undefined;
  part.source.read = () =>
    new Promise((resolve) => {
      answerLate = () => {
        resolve(makeKeyState());
      };
    });
  const again = part.here.again();
  await hostOf(part).onIssue();
  answerLate();
  await again;
  assert.equal(hostOf(part).state, 'kept');
});

void test('of two reads answered out of order the one begun last is shown', async () => {
  const part = makePart();
  await part.here.opened;
  const answers: ((state: AgentKeyState) => void)[] = [];
  part.source.read = () =>
    new Promise((resolve) => {
      answers.push(resolve);
    });
  const reads = [part.here.again(), part.here.again()];
  await new Promise(setImmediate);
  answers[1]?.(makeKeptState());
  answers[0]?.(makeKeyState());
  await Promise.all(reads);
  assert.deepEqual([hostOf(part).state, part.drawn], ['kept', ['none', 'kept']]);
});

void test('the clients and the key are one part of the page, and both are read again', async () => {
  const store = fakeConnections([makeConnection()]);
  const { deps, source, here } = makePart();
  await here.opened;
  const part = openConnectionsPart(new ConnectionsKeeper(store, 'https://acme.vikha.example/mcp'), deps, makeSigning());
  await part.again();
  await part.again();
  const { mcp, agentKey } = part.props();
  assert.deepEqual([mcp?.clients.length, agentKey?.state], [1, 'none']);
  assert.deepEqual([store.calls.length, source.calls.length], [3, 4]);
});
