// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Why a save of a task kept in Vikha, or of a link between two of them, is not kept, as GanttApp's forms read it. */
import type { LinkWrong } from '@vikha/domain';
import type { LinkRefusal } from '../../../design-system/index.d.ts';
import type { WindowTask } from './ownTaskChange.ts';
import { ConflictError, RequestRefusedError } from './ports.ts';

/** A task refused for one field of its form. */
export class TaskRefusedError extends RequestRefusedError {
  /** The field, by its name in the form's draft. */
  readonly field: string;
  /** What is wrong with it, for whoever has words of their own for it. */
  readonly kind: string;
  override readonly name = 'TaskRefusedError';

  constructor(field: string, kind: string, message: string) {
    super(message);
    this.field = field;
    this.kind = kind;
  }
}

/** What a link's refusal says beside its kind, as GanttApp reads it: each part is there only where it is said. */
export type LinkRefused = Pick<LinkRefusal, 'keys' | 'link' | 'field' | 'of'>;

/**
 * A link that is not made, taken away or put back, alone or with the save of a task's form.
 *
 * @remarks
 * What is not said of it is not there, as its type has it: those fields are declared alone, since a field of a class is
 * there even when it holds nothing.
 */
export class LinkRefusedError extends RequestRefusedError implements LinkRefusal {
  readonly kind: LinkWrong;
  /** The tasks of the circle it would close, in their order; null for one closed to the reader. */
  declare readonly keys?: (string | null)[];
  /** The link the two tasks have already. */
  declare readonly link?: NonNullable<LinkRefusal['link']>;
  /** In the save of a form: a link was refused and not the task. */
  declare readonly field?: 'links';
  /** Which one: its place among those the save makes, or its id among those it takes away. */
  declare readonly of?: number | string;
  override readonly name = 'LinkRefusedError';

  constructor(kind: LinkWrong, message: string, said: LinkRefused = {}) {
    super(message);
    this.kind = kind;
    Object.assign(this, said);
  }
}

/** A task somebody else changed meanwhile, with the task as it is now. */
export class TaskChangedError extends ConflictError {
  readonly task: WindowTask;

  constructor(message: string, task: WindowTask) {
    super(message);
    this.task = task;
  }
}

/** A save with no answer, or with one that does not say whether it was kept. */
export class LostAnswerError extends Error {
  override readonly name = 'LostAnswerError';
  /** The request's id in the server's log, as a problem reported from the page tells it; null when none came. */
  readonly code: string | null;

  constructor(
    message: string,
    { cause, code = null }: { readonly cause?: unknown; readonly code?: string | null } = {},
  ) {
    super(message, { cause });
    this.code = code;
  }
}
