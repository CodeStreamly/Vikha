// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who is in each of many workspaces, read together, for the copy's workspaces over memory (`naming.ts`). */
import type { ListedRead, SeatsStore } from '../src/application/listPorts.ts';
import { teamFrom } from '../src/domain/team.ts';
import type { MemoryMembers } from './memoryMembers.ts';
import type { MemoryVisits, MemoryWorkspaces } from './memoryWorkspaces.ts';

/** What the seats are read from: the workspaces, their members and the days people came in. */
interface SeatsGround {
  readonly store: MemoryWorkspaces;
  readonly members: MemoryMembers;
  readonly visits: MemoryVisits;
}

/** The seats of the workspaces in memory. */
export class MemorySeats implements SeatsStore {
  readonly #ground: SeatsGround;

  /** Over these. */
  constructor(ground: SeatsGround) {
    this.#ground = ground;
  }

  /** What the list reads of these workspaces, those the store keeps. */
  async among(workspaces: readonly string[], email: string): Promise<ReadonlyMap<string, ListedRead>> {
    const read = await Promise.all(workspaces.map(async (id) => [id, await this.#of(id, email)] as const));
    return new Map(read.flatMap(([id, one]) => (one === null ? [] : [[id, one]])));
  }

  /** What the list reads of this workspace; null when it is not kept. */
  async #of(id: string, email: string): Promise<ListedRead | null> {
    const { store, members, visits } = this.#ground;
    const kept = await store.asKept(id);
    if (kept === null) return null;
    const seats = { team: teamFrom(kept.workspace.settings.team ?? {}), members: await members.kept(id) };
    return { keeping: kept.keeping, ...seats, roles: [...members.held], lastIn: await visits.lastOf(id, email) };
  }
}
