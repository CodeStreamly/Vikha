// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why a change of a workspace's priorities, or of a project's choice of them, is not made: what is wrong with it as a
 * kind the page has words for, or what it was made on is there no more.
 */
import { FieldKindError, RefusedError } from './recording.ts';

/** What is wrong with a field of a priority or of a choice. */
type PriorityWrong = 'empty' | 'taken' | 'long' | 'none';

/** Each in words, for whoever shows no words of their own for its kind. */
const WRONG: Readonly<Record<PriorityWrong, string>> = {
  empty: 'It needs a name',
  taken: 'Another priority has this name',
  long: 'A name is at most 40 characters long',
  none: 'A project works with one priority at least',
};

/** The same of too many words of when to choose it. */
const NOTE_LONG = 'When to choose it takes at most 200 characters';

/** A priority or a choice refused for one field of its form. */
export class PriorityRefusedError extends FieldKindError<PriorityWrong> {
  /** The refusal of this kind, of this field. */
  constructor(field: 'name' | 'note' | 'ids', kind: PriorityWrong) {
    super(field, kind, field === 'note' ? NOTE_LONG : WRONG[kind]);
  }
}

/** A priority that cannot be removed: the only one, or one tasks have while nobody said which they get. */
export class PriorityStuckError extends RefusedError {
  readonly kind: 'last' | 'used';
  /** How many tasks have it; null for the only one. */
  readonly tasks: number | null;

  /** The refusal over this many tasks; of the only one when none is given. */
  constructor(tasks: number | null = null) {
    super(
      tasks === null
        ? 'It is the only priority: tasks need one'
        : `It has tasks (${String(tasks)}): say which priority they get`,
    );
    this.kind = tasks === null ? 'last' : 'used';
    this.tasks = tasks;
  }
}
