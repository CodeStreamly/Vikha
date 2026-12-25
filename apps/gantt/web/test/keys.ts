// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Agent keys of the server for the page's tests: a workspace's state, and a source that keeps it. */
import type { AgentKeyState } from '@vikha/domain';
import type { AgentKeySource } from '../src/application/agentKey.ts';

/** Where agents connect in these tests. */
const ADDRESS = 'https://acme.vikha.example/mcp';

/** A workspace with no key; `over` changes some of it. */
export function makeKeyState(over: Partial<AgentKeyState> = {}): AgentKeyState {
  return { state: 'none', set: null, mark: null, address: ADDRESS, ...over };
}

/** The state after Dana set a key, its mark `mark-1`; `over` changes some of it. */
export function makeKeptState(over: Partial<AgentKeyState> = {}): AgentKeyState {
  return makeKeyState({ state: 'kept', set: { by: 'Dana', at: '2026-12-03T18:15:00Z' }, mark: 'mark-1', ...over });
}

/** What a call was asked with: the workspace, then the mark the page saw when it saw a key. */
function asked(id: string, seen: string | null): string {
  return seen === null ? id : `${id} ${seen}`;
}

/** A source answering this state to a read, its acts done by Dana with the key `key-1`; the calls it was asked. */
export function fakeKeys(state = makeKeyState()): AgentKeySource & { calls: string[]; state: AgentKeyState } {
  const fake = {
    calls: [] as string[],
    state,
    read: (id: string) => answer('read', id, fake.state),
    issue: (id: string, seen: string | null) => answer('issue', asked(id, seen), { ...makeKeptState(), key: 'key-1' }),
    replace: (id: string, seen: string | null) =>
      answer('replace', asked(id, seen), { ...makeKeptState({ mark: 'mark-2' }), key: 'key-1' }),
    remove: (id: string, seen: string | null) => answer('remove', asked(id, seen), makeKeyState()),
  };
  const answer = <T>(act: string, id: string, given: T): Promise<T> => {
    fake.calls.push(`${act} ${id}`);
    return Promise.resolve(given);
  };
  return fake;
}
