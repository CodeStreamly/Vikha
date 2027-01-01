// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's store of a workspace's statuses, types and priorities in memory for the page's tests, held to the shared
 * rules, and a plan open with the lists.
 */
import {
  canonical,
  meaningStuck,
  prioritiesOrdered,
  priorityWith,
  priorityWithout,
  removalStuck,
  USUAL_PRIORITIES,
  workProblem,
  workWith,
  workWithout,
  type PriorityAsked,
  type WorkAsked,
  type WorkEntry,
  type WorkLists,
} from '@vikha/domain';
import { makeLumenWork } from '@vikha/domain/testing';
import type { Opened } from '../src/application/loadPlan.ts';
import type { PulledPlan } from '../src/application/ports.ts';
import type { KeptLists, WorkStore } from '../src/application/work.ts';
import { EntryChangedError, WorkRefusedError } from '../src/application/workRefusals.ts';
import { plan } from './fixtures.ts';

/** Lumen Works' lists as the server keeps them, with the priorities every workspace starts with, and these in place of any. */
export function makeKeptLists(over: Partial<KeptLists> = {}): KeptLists {
  return { ...makeLumenWork(), ...USUAL_PRIORITIES, ...over };
}

/** The entry a change makes, as the server holds it: one added under this id. */
function entryOf(asked: Exclude<WorkAsked, { action: 'work.remove' }>, id: string): WorkEntry {
  if (asked.action === 'work.add') {
    return asked.list === 'types'
      ? { list: 'types', entry: { ...asked.entry, id } }
      : { list: 'statuses', entry: { ...asked.entry, id } };
  }
  return asked.list === 'types'
    ? { list: 'types', entry: { ...asked.was, ...asked.entry } }
    : { list: 'statuses', entry: { ...asked.was, ...asked.entry } };
}

/** A change of the priorities but a new order of them. */
type PriorityKept = Exclude<PriorityAsked, { action: 'priority.move' }>;

/** The server's lists in memory: a change is made over what is held now, or refused as the server refuses it. */
export class FakeWorkStore implements WorkStore {
  lists: KeptLists;
  /** Every change asked, in order. */
  readonly asked: (WorkAsked | PriorityAsked)[] = [];

  /** The store holding these lists, with the priorities every workspace starts with unless they say others. */
  constructor(lists: WorkLists | KeptLists) {
    this.lists = { ...USUAL_PRIORITIES, ...lists };
  }

  /** Make the change; an entry it adds is `server-1`, `server-2`... by how many were asked before it. */
  async change(asked: WorkAsked | PriorityAsked): Promise<KeptLists> {
    this.asked.push(asked);
    this.lists = await Promise.resolve({ ...this.lists, ...this.#after(asked) });
    return this.lists;
  }

  #after(asked: WorkAsked | PriorityAsked): Partial<KeptLists> {
    if (asked.action === 'priority.move') return prioritiesOrdered(this.lists, asked.order);
    if ('was' in asked) this.#unchanged(asked);
    if (!('list' in asked)) return this.#ranked(asked);
    return asked.action === 'work.remove' ? this.#without(asked) : this.#with(asked);
  }

  #unchanged(asked: Extract<WorkAsked | PriorityAsked, { was: unknown }>): void {
    const held = [...this.lists['list' in asked ? asked.list : 'priorities']].find(({ id }) => id === asked.was.id);
    if (canonical(held ?? null) !== canonical(asked.was))
      throw new EntryChangedError('The statuses and types changed', held ?? null);
  }

  #ranked(asked: PriorityKept): Partial<KeptLists> {
    if (asked.action === 'priority.remove') return priorityWithout(this.lists, asked.was.id, asked.to);
    const { first: isFirst = false, ...said } = asked.entry;
    const id = asked.action === 'priority.edit' ? asked.was.id : `server-${String(this.asked.length)}`;
    return priorityWith(this.lists, { ...said, id }, isFirst);
  }

  #without(asked: Extract<WorkAsked, { action: 'work.remove' }>): WorkLists {
    const about: WorkEntry =
      asked.list === 'types' ? { list: 'types', entry: asked.was } : { list: 'statuses', entry: asked.was };
    if (removalStuck(this.lists, about, asked.to) !== null)
      throw new WorkRefusedError('It is the last one', { field: 'id' });
    return workWithout(this.lists, about, asked.to);
  }

  #with(asked: Exclude<WorkAsked, { action: 'work.remove' }>): WorkLists {
    const about = entryOf(asked, `server-${String(this.asked.length)}`);
    const [field] = Object.keys(workProblem(this.lists, about));
    if (field !== undefined) throw new WorkRefusedError('It cannot be kept', { field });
    if (about.list === 'statuses' && meaningStuck(this.lists, about.entry) !== null)
      throw new WorkRefusedError('It is the last one', { field: 'means' });
    return workWith(this.lists, about);
  }
}

/** A plan with these lists and two tasks, as the page has it open. */
export function makeOpenedWork(work: WorkLists): Opened & { readonly plan: PulledPlan } {
  return { plan: { ...plan(), work }, strip: '', state: 'ready' };
}
