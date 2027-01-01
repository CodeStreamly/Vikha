// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of the time off kept in Vikha: the store in memory, Dana's leave as kept and as the page sends it, a change
 * of it, and who makes one.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/timeOffFactories.test.ts`.
 */
import type { KeptTimeOff, TimeOffAction, TimeOffChange } from '@vikha/domain';
import type { Opened, TimeOffStore } from '../src/application/ports.ts';
import { unchangedSince } from '../src/domain/conflict.ts';
import type { MovedTimeOff, TimeOffMaking, TimeOffSent } from '../src/domain/keepingTimeOff.ts';
import { without } from '../src/domain/recording.ts';
import type { PlanGround } from '../src/domain/rights.ts';
import { MemoryKept } from './memoryKept.ts';
import { makeRights } from './rights.ts';

/** The id of the first time off a store in memory keeps. */
export const FIRST_ID = '00000000-0000-4000-8000-000000000001';

/** Dana's leave of Monday to Wednesday 7 to 9 Dec 2026, asked for on Thursday 3 Dec and waiting. */
export function makeKeptTimeOff(over: Partial<KeptTimeOff> = {}): KeptTimeOff {
  return {
    ...{ id: FIRST_ID, person: 'dev-1', from: '2026-12-07', to: '2026-12-09', hours: null, kind: 'leave' },
    ...{ note: 'Trip', state: 'asked', reason: '', asked: '2026-12-03', by: null, source: null, log: [] },
    ...over,
  };
}

/** The same leave as the page sends it. */
export function makeSentTimeOff(over: Partial<TimeOffSent> = {}): TimeOffSent {
  const days = { from: '2026-12-07', to: '2026-12-09', hours: null };
  return { person: 'dev-1', ...days, kind: 'leave', note: 'Trip', reason: '', ...over };
}

/** A change by Dana, in the words the page writes, with no comment. */
export function makeTimeOffChange(action: TimeOffAction, over: Partial<TimeOffChange> = {}): TimeOffChange {
  return { action, by: 'dev-1', comment: '', summary: 'told by the page', ...over };
}

/** Dana and Pat on the plan, on no project. */
const GROUND: PlanGround = { projects: [], people: [{ id: 'dev-1' }, { id: 'pm-1' }] };

/** Dana as a member doing this, on a plan with her and Pat, at 14:05 on 3 Dec 2026. */
export function makeMaking(action: TimeOffAction, over: Partial<TimeOffMaking> = {}): TimeOffMaking {
  const people = new Set(['dev-1', 'pm-1']);
  const who = { rights: makeRights({ role: 'member' }), people };
  return { change: makeTimeOffChange(action), ...who, at: '2026-12-03T14:05', ...over };
}

/** Pat, a manager of every project, doing this. */
export function makeDeciding(action: TimeOffAction, over: Partial<TimeOffMaking> = {}): TimeOffMaking {
  const change = makeTimeOffChange(action, { by: 'pm-1' });
  return makeMaking(action, { change, rights: makeRights({ person: 'pm-1', ground: GROUND }), ...over });
}

/** The time off kept in memory, each under an id numbered from {@link FIRST_ID}. */
export class MemoryTimeOff extends MemoryKept<KeptTimeOff> implements TimeOffStore {
  /** The store with these kept before. */
  constructor(...given: readonly KeptTimeOff[]) {
    super(given, ({ id }) => id);
  }

  /** Keep time off that begins. */
  add(begun: MovedTimeOff): Promise<KeptTimeOff> {
    const id = FIRST_ID.slice(0, -4) + String(this.kept.size + 1).padStart(4, '0');
    return Promise.resolve(this.#keep(id, [], begun));
  }

  /** Keep the time off moved, at the version it was opened on. */
  async move({ id, seen }: Opened, move: (held: KeptTimeOff) => MovedTimeOff): Promise<KeptTimeOff> {
    const held = await Promise.resolve(this.kept.get(id));
    if (held === undefined) throw new Error(`no time off ${id}`);
    unchangedSince(held.log, seen, 'time off');
    return this.#keep(id, held.log, move(held));
  }

  /** Keep it under this id with the step after these lines. */
  #keep(id: string, log: KeptTimeOff['log'], { off, step }: MovedTimeOff): KeptTimeOff {
    const kept = { ...off, id, log: [...log, without(step, ['before'])] };
    this.kept.set(id, kept);
    return kept;
  }
}
