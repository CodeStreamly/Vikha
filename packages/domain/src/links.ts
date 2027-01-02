// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links between two tasks: one record each with its kind, what a save of them asks and answers, and the line each
 * leaves in the history of both tasks.
 *
 * @remarks
 * `from` is the task the kind's first name is said of; of a kind by time it is the one that waits. What a kind does is
 * read from `holds` and `until`, never from its id.
 */

/** The end of a task a link by time holds, or the one that frees it. */
export type LinkMoment = 'start' | 'end';

/** Which of the two tasks of a link one is. */
export type LinkSide = 'from' | 'to';

/** What a link says of its two tasks. */
export interface LinkKind {
  readonly id: string;
  /** What it is called, said of `from`; null for one Vikha brings, called in the reader's language. */
  readonly name: string | null;
  /** What it is called from the other side; null as the name, and for one called the same from both. */
  readonly back: string | null;
  /** What it is for and when to choose it; null as the name. */
  readonly note: string | null;
  /** One Vikha brings: never changed or removed. */
  readonly ready?: true;
  /** Called the same from both sides. */
  readonly same?: true;
  /** The end of `from` it holds; absent on one that holds nobody. */
  readonly holds?: LinkMoment;
  /** The end of `to` that frees it; there whenever `holds` is. */
  readonly until?: LinkMoment;
}

/** The two tasks of a link by their keys, and its kind. */
export interface LinkEnds {
  readonly kind: string;
  readonly from: string;
  readonly to: string;
}

/** One link of the plan, as its reader is sent it. */
export interface TaskLink {
  /** Never changes; of a tracker's made of its two keys, and null where one of them is closed to the reader. */
  id: string | null;
  kind: string;
  /** Null with `closed`. */
  from: string | null;
  /** Null with `closed`. */
  to: string | null;
  /** Null where nobody said who made it. */
  by: string | null;
  /** Null where nobody said when. */
  at: string | null;
  /** The agent that made it for that person; absent when the person did. */
  agent?: string;
  /** The tracker keeps it, and it is only read here. */
  tracker?: true;
  /** One of its tasks is closed to the reader: that end is null. */
  closed?: true;
  /** Sent with `closed`: whether it still holds the one that waits. */
  open?: boolean;
}

/** The part of the plan that says how its tasks are linked. */
export interface PlannedLinks {
  /** In the order they were made. */
  links: TaskLink[];
}

/** The links a save of a task changes; the task itself is called `self` in them. */
export interface LinkEdits {
  readonly add: readonly LinkEnds[];
  /** The ids of those taken away. */
  readonly remove: readonly string[];
}

/** What a save did with links, beside the task it answers with. */
export interface LinksSaved {
  made: TaskLink[];
  /** The ids of those that are there no more. */
  removed: string[];
}

/** Where the other task of a line stood last, kept and never sent; `tracker` when the tracker alone names it. */
export type LinkStood = { readonly type: string; readonly project: string } | { readonly tracker: true };

/** What a history says of a link beside who, when and why: this task's side of it, and the other task. */
export interface LinkTold {
  field: 'link';
  /** The id to put it back by; absent where that is not offered. */
  link?: string;
  kind: string;
  /** What its kind was called that day; null for one Vikha brings. */
  name: string | null;
  side: LinkSide;
  /** The other task; null on a link made. */
  from: string | null;
  /** The other task; null on a link taken away. */
  to: string | null;
  /** The other task is closed to the reader, or nothing says where it stood: its key is not there. */
  closed?: true;
  /** The other task is there no more, and the reader was sent it. */
  known?: true;
}

/** Why a link is not made, in the order they are asked. */
export type LinkWrong = 'gone' | 'forbidden' | 'tracker' | 'self' | 'own' | 'twice' | 'circle';
