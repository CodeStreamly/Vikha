// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The kinds of links Vikha brings, in the order they are offered: what each holds, and its words in English.
 *
 * @remarks
 * They are the design system's `GanttLinks.READY`. A kind itself is unnamed: the page calls it in its reader's language,
 * and the words here are for whoever reads English alone, an agent and a refusal.
 */
import type { LinkKind, LinkMoment, LinkSide } from './links.ts';

/** What a kind by time holds of the task that waits, and what of the other one frees it. */
interface ByTime {
  readonly holds: LinkMoment;
  readonly until: LinkMoment;
}

/** A kind by meaning holds nobody. */
interface ByMeaning {
  readonly holds?: never;
  readonly until?: never;
}

/** What a kind is called in English from either side, and when to choose it. */
interface KindWords {
  readonly name: string;
  readonly back: string;
  readonly note: string;
}

/** The English words of each kind, by its id. */
const ENGLISH = {
  startAfterEnd: {
    name: 'waits for the end of',
    back: 'holds the start of',
    note: 'It can be started once the other task is finished. Fits most often.',
  },
  startAfterStart: {
    name: 'starts no earlier than',
    back: 'lets start',
    note: 'It can be started once the other task has been started.',
  },
  endAfterEnd: {
    name: 'ends no earlier than',
    back: 'holds the end of',
    note: 'It can be finished once the other task is finished.',
  },
  endAfterStart: {
    name: 'ends once this starts',
    back: 'lets end by starting',
    note: 'It can be finished once the other task has been started: the old is switched off when the new one works.',
  },
  cameFrom: {
    name: 'grew out of',
    back: 'gave rise to',
    note: 'Where this task came from: a bug, a question or other work.',
  },
  checks: {
    name: 'checks',
    back: 'is checked by',
    note: 'A test, a review or an acceptance of what the other task made.',
  },
  related: {
    name: 'related to',
    back: 'related to',
    note: 'About the same thing, and neither waits for the other.',
  },
  repeats: {
    name: 'repeats',
    back: 'is repeated by',
    note: 'The same thing written twice, to be done once.',
  },
} as const satisfies Readonly<Record<string, KindWords>>;

/** A kind Vikha brings; one by time says both what it holds and what frees it. */
export type ReadyLinkKind = LinkKind & { readonly id: keyof typeof ENGLISH } & (ByTime | ByMeaning);

/** What every kind Vikha brings has alike. */
const READY = { name: null, back: null, note: null, ready: true } as const;

/** The kinds Vikha brings, in the order they are offered: those by time, then those by meaning. */
export const LINK_KINDS: readonly ReadyLinkKind[] = [
  { ...READY, id: 'startAfterEnd', holds: 'start', until: 'end' },
  { ...READY, id: 'startAfterStart', holds: 'start', until: 'start' },
  { ...READY, id: 'endAfterEnd', holds: 'end', until: 'end' },
  { ...READY, id: 'endAfterStart', holds: 'end', until: 'start' },
  { ...READY, id: 'cameFrom' },
  { ...READY, id: 'checks' },
  { ...READY, id: 'related', same: true },
  { ...READY, id: 'repeats' },
];

/** The kind of this id; undefined for one Vikha does not bring. */
export function linkKindOf(id: string): ReadyLinkKind | undefined {
  return LINK_KINDS.find((kind) => kind.id === id);
}

/** What the kind is called in English from this side of a link. */
export function linkSaid({ id }: ReadyLinkKind, side: LinkSide): string {
  const { name, back } = ENGLISH[id];
  return side === 'from' ? name : back;
}

/** What the kind is for and when to choose it, in English. */
export function linkNote({ id }: ReadyLinkKind): string {
  return ENGLISH[id].note;
}
