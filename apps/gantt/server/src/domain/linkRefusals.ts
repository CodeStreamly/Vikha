// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A link that is not made, taken away or put back: why as a kind, and in words for whoever has none of their own for it. */
import type { LinkWrong, ReadLink } from '@vikha/domain';
import { calledOrClosed } from './linksOfTask.ts';
import { RefusedError } from './recording.ts';

/** Which link of a form it is: its place among those to make, or the id of one to take away. */
export type LinkOf = number | string;

/** What is wrong with the link, as whoever asks for it may know it. */
export interface LinkTurnedDown {
  readonly kind: LinkWrong;
  /** The tasks of the circle it would close, from the one that waits; null for one closed to the asker. */
  readonly keys?: readonly (string | null)[];
  /** The link the two have already; absent where the asker is not sent it. */
  readonly link?: ReadLink;
  /** The key of a task links never stand on, when that is why. */
  readonly barred?: string;
}

/** Each refusal in words. */
const REFUSED: Readonly<Record<LinkWrong, string>> = {
  gone: 'One of the two tasks, the link or its kind is not here',
  forbidden:
    'You may not do this: a link by time takes the right to change the task that waits, any other to change either',
  tracker: 'A tracker keeps the link or the task that would wait: change it there',
  self: 'A task is not linked with itself',
  own: 'A task of a project does not wait for one only its owner sees',
  twice: 'These two tasks are linked already',
  circle: 'This would close a circle',
};

/** The circle as it is said: who would wait for whom. */
function circleSaid(keys: readonly (string | null)[]): string {
  const named = keys.map(calledOrClosed);
  return named
    .map((key, at) => `${key}${at === 0 ? ' waits' : ''} for ${named[at + 1] ?? String(named[0])}`)
    .join(', ');
}

/** The refusal in words, naming the tasks and the link it is over. */
function wordsOf({ kind, keys, link, barred }: LinkTurnedDown): string {
  if (barred !== undefined) return `Links stand between tasks: ${barred} is a milestone or ongoing work`;
  const over = keys === undefined ? (link?.id ?? null) : circleSaid(keys);
  return over === null ? REFUSED[kind] : `${REFUSED[kind]}: ${over}`;
}

/** Which one of a form's links it is, as its body names it; nothing for a link asked for alone. */
function placeOf(of: LinkOf | undefined): string {
  if (of === undefined) return '';
  return typeof of === 'number' ? `links.add[${String(of)}]: ` : `links.remove «${of}»: `;
}

/** A link refused, alone or with the save of a task's form, which is then not kept either. */
export class LinkRefusedError extends RefusedError {
  readonly kind: LinkWrong;
  /** What the answer says beside the kind, each only where there is something to say. */
  readonly told: Readonly<Record<string, unknown>>;

  /** The refusal of the link asked for alone, or of this one of a form's. */
  constructor(refused: LinkTurnedDown, of?: LinkOf) {
    super(`${placeOf(of)}${wordsOf(refused)}`);
    const { kind, keys, link } = refused;
    this.kind = kind;
    this.told = {
      ...(keys && { keys }),
      ...(link && { link }),
      ...(of === undefined ? {} : { field: 'links', of }),
    };
  }
}
